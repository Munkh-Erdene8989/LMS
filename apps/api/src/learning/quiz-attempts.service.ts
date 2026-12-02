import { Injectable } from '@nestjs/common';
import type { LessonProgress, Prisma, QuizAttempt } from '@lms/db';
import {
  QUIZ_ATTEMPTS_PER_DAY,
  quizNextAttemptAt,
  quizVisitedQuestions,
  scoreQuizV2,
  toQuizViewV2,
  type LessonAccessReason,
  type QuizAnswerV2,
  type QuizAttemptOrder,
  type QuizAttemptResult,
  type QuizAttemptView,
  type QuizInProgressView,
  type QuizQuestionResult,
  type QuizState,
} from '@lms/shared';
import { ApiError } from '../auth/errors';
import { LessonAccessPolicy, type LessonViewer, type OpenedLesson } from '../catalog/lesson-access';
import { PrismaService } from '../prisma/prisma.service';
import type { Db } from '../purchases/entitlements';
import { CertificatesService } from './certificates.service';
import { LearningErrors as E } from './errors';
import { bumpProgress, progressView } from './progress';
import { QuizFilesService } from './quiz-files.service';
import { QuizGradingService } from './quiz-grading.service';
import { answersMatchQuiz, asQuizV2, buildOrder, hasAnswer, isValidAnswer } from './quiz';

const ATTEMPTS_SHOWN = 20;

/** Багш (өөрийн quiz-ийг шалгах), админд хурдны хязгаар, `maxAttempts` үгүй — зөв хариултыг аль хэдийн мэднэ. */
export function rateLimited(access: LessonAccessReason): boolean {
  return access === 'OWNED' || access === 'ORG' || access === 'PREVIEW';
}

/**
 * Quiz оролдлогын амьдралын мөчлөг (ticket 50): эхлэх → autosave → илгээх.
 * - Learner × lesson бүрт нэг л IN_PROGRESS (advisory lock + partial unique index).
 * - Илгээхэд quiz-ийн хуулбар хадгалж, оноолно: гараар шалгах хариулттай бол PENDING_REVIEW, үгүй бол GRADED.
 * - Хамгийн өндөр оноо, lesson дуусах нь зөвхөн GRADED оролдлогоос. `maxAttempts`-д зөвхөн илгээсэн оролдлого тооцогдоно.
 * - Хурдны хязгаар (30 сек / 24 цагт 10) илгээсэн оролдлогуудаар, learner-т.
 */
@Injectable()
export class QuizAttemptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LessonAccessPolicy,
    private readonly certificates: CertificatesService,
    private readonly grading: QuizGradingService,
    private readonly files: QuizFilesService,
  ) {}

  /** Эхлэх, эсвэл байгаа IN_PROGRESS оролдлогыг буцаах. */
  async start(viewer: LessonViewer, lessonId: string): Promise<QuizInProgressView> {
    const { lesson, access } = await this.openQuiz(viewer, lessonId);
    const quiz = asQuizV2(lesson.content);
    return this.prisma.$transaction(async (tx) => {
      await lock(tx, viewer.id, lesson.id);
      const existing = await tx.quizAttempt.findFirst({ where: { userId: viewer.id, lessonId: lesson.id, status: 'IN_PROGRESS' } });
      if (existing) return inProgressView(existing);
      if (rateLimited(access)) await assertAttemptAllowed(tx, viewer.id, lesson.id, quiz.settings.maxAttempts, false);
      const order = buildOrder(quiz);
      const created = await tx.quizAttempt.create({
        data: {
          userId: viewer.id,
          lessonId: lesson.id,
          courseId: lesson.courseId,
          status: 'IN_PROGRESS',
          answers: [],
          order: (order ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
      return inProgressView(created);
    });
  }

  /** Autosave: хариултуудыг бүтнээр нь солино. */
  async save(viewer: LessonViewer, lessonId: string, attemptId: string, answers: QuizAnswerV2[]): Promise<QuizInProgressView> {
    const { lesson } = await this.openQuiz(viewer, lessonId);
    if (!answersMatchQuiz(asQuizV2(lesson.content), answers)) throw E.invalidAnswers();
    const attempt = await this.prisma.quizAttempt.findFirst({ where: { id: attemptId, userId: viewer.id, lessonId: lesson.id } });
    if (!attempt) throw E.attemptNotFound();
    if (attempt.status !== 'IN_PROGRESS') throw E.attemptClosed();
    const { count } = await this.prisma.quizAttempt.updateMany({
      where: { id: attemptId, status: 'IN_PROGRESS' },
      data: { answers: answers as unknown as Prisma.InputJsonValue },
    });
    if (count === 0) throw E.attemptClosed();
    return inProgressView({ ...attempt, answers: answers as unknown as Prisma.JsonValue });
  }

  /** Илгээх: snapshot хадгалж, оноолно. */
  async submit(viewer: LessonViewer, lessonId: string, attemptId: string): Promise<QuizAttemptResult> {
    const { lesson, access } = await this.openQuiz(viewer, lessonId);
    const limited = rateLimited(access);
    const quiz = asQuizV2(lesson.content);

    // Файл асуултын хариулт: storage-оос эцсийн шалгалт (MIME, хэмжээ, тоо, prefix) — transaction-аас гадна.
    const pre = await this.prisma.quizAttempt.findFirst({ where: { id: attemptId, userId: viewer.id, lessonId: lesson.id } });
    if (pre?.status === 'IN_PROGRESS') {
      for (const a of (pre.answers ?? []) as unknown as QuizAnswerV2[]) {
        const q = quiz.questions.find((x) => x.id === a.questionId);
        if (q?.type === 'file' && a.fileKeys?.length) await this.files.validateAnswerFiles(attemptId, q.id, a.fileKeys);
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await lock(tx, viewer.id, lesson.id);
      const attempt = await tx.quizAttempt.findFirst({ where: { id: attemptId, userId: viewer.id, lessonId: lesson.id } });
      if (!attempt) throw E.attemptNotFound();
      if (attempt.status !== 'IN_PROGRESS') throw E.attemptClosed();
      if (limited) await assertAttemptAllowed(tx, viewer.id, lesson.id, quiz.settings.maxAttempts, true);

      // Autosave-ийн дараа quiz засагдсан байж болно — одоогийн quiz-д таарахгүй хариултыг хасна.
      const byId = new Map(quiz.questions.map((q) => [q.id, q]));
      const answers = ((attempt.answers ?? []) as unknown as QuizAnswerV2[]).filter((a) => {
        const q = byId.get(a.questionId);
        return !!q && isValidAnswer(q, a);
      });
      const given = new Map(answers.map((a) => [a.questionId, a]));
      const missing = quizVisitedQuestions(quiz, answers).find((q) => q.required && !hasAnswer(given.get(q.id)));
      if (missing) throw E.requiredMissing();

      const score = scoreQuizV2(quiz, answers);
      const now = new Date();
      const graded = !score.needsReview;
      const passed = graded && (score.maxPoints === 0 || score.scorePercent >= quiz.settings.passPercent);
      const updated = await tx.quizAttempt.update({
        where: { id: attempt.id },
        data: {
          status: graded ? 'GRADED' : 'PENDING_REVIEW',
          answers: answers as unknown as Prisma.InputJsonValue,
          quizSnapshot: quiz as unknown as Prisma.InputJsonValue,
          results: score.results as unknown as Prisma.InputJsonValue,
          earnedPoints: score.earnedPoints,
          maxPoints: score.maxPoints,
          correctCount: score.results.filter((r) => r.maxPoints > 0 && r.pointsAwarded === r.maxPoints).length,
          questionCount: score.results.length,
          scorePercent: score.scorePercent,
          passPercent: quiz.settings.passPercent,
          passed,
          submittedAt: now,
          gradedAt: graded ? now : null,
          releasedAt: graded && quiz.settings.releaseMode === 'immediate' ? now : null,
        },
      });
      // Явц зөвхөн GRADED оролдлогоос (PENDING_REVIEW үед зөвхөн "үзсэн" тэмдэг). Оноогүй quiz (max = 0) —
      // "дууссан", дунджид орохгүй.
      const progress = await bumpProgress(
        tx,
        viewer.id,
        lesson,
        graded ? { bestScorePercent: score.maxPoints > 0 ? score.scorePercent : undefined, complete: passed } : {},
      );
      return {
        attempt: learnerAttemptView(updated),
        progress: progressView(progress),
        quiz: await this.state(tx, viewer.id, lesson, progress, limited),
        passed,
        pending: !graded,
        attemptId: attempt.id,
      };
    });
    // Тэнцсэн GRADED оролдлого lesson-ыг дуусгаж / хамгийн өндөр оноог өсгөж болно → дундаж өөрчлөгдөнө.
    if (result.pending) await this.grading.notifyReviewRequested(result.attemptId);
    if (result.passed) await this.certificates.issueIfEligible(viewer.id, lesson.courseId);
    return { attempt: result.attempt, progress: result.progress, quiz: result.quiz };
  }

  /**
   * Хуучин `POST .../quiz-attempts` (хариултаа нэг дор илгээх) — шинэ урсгал руу: эхлэх → хадгалах → илгээх.
   * Web (ticket 55) шинэ endpoint руу шилжих хүртэл хэвээр.
   */
  async submitAll(viewer: LessonViewer, lessonId: string, answers: QuizAnswerV2[]): Promise<QuizAttemptResult> {
    const { lesson } = await this.openQuiz(viewer, lessonId);
    if (!answersMatchQuiz(asQuizV2(lesson.content), answers)) throw E.invalidAnswers();
    // Зэрэг ирсэн хүсэлт нэг IN_PROGRESS-ийг хуваалцаж, нэг нь түрүүлж илгээвэл бусад нь шинэ оролдлого эхлүүлж,
    // хурдны хязгаарт (429) таарна.
    for (let tries = 0; ; tries++) {
      try {
        const started = await this.start(viewer, lessonId);
        await this.save(viewer, lessonId, started.id, answers);
        return await this.submit(viewer, lessonId, started.id);
      } catch (e) {
        if (tries >= 1 || !(e instanceof ApiError) || (e.getResponse() as { code?: string }).code !== 'QUIZ_ATTEMPT_CLOSED') throw e;
      }
    }
  }

  async state(db: Db, userId: string, lesson: OpenedLesson, row: LessonProgress | null, limited: boolean): Promise<QuizState> {
    const quiz = asQuizV2(lesson.content);
    const submittedWhere = { userId, lessonId: lesson.id, status: { not: 'IN_PROGRESS' } } as const;
    const [submitted, submittedCount, inProgress] = await Promise.all([
      db.quizAttempt.findMany({ where: submittedWhere, orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }], take: ATTEMPTS_SHOWN }),
      db.quizAttempt.count({ where: submittedWhere }),
      db.quizAttempt.findFirst({ where: { userId, lessonId: lesson.id, status: 'IN_PROGRESS' } }),
    ]);
    const best = row?.bestScorePercent ?? null;
    return {
      passPercent: quiz.settings.passPercent,
      questionCount: quiz.questions.length,
      bestScorePercent: best,
      passed: best !== null && best >= quiz.settings.passPercent,
      maxAttempts: quiz.settings.maxAttempts,
      submittedCount,
      attempts: submitted.map(learnerAttemptView),
      inProgress: inProgress ? inProgressView(inProgress) : null,
      // `ATTEMPTS_SHOWN` ≥ `QUIZ_ATTEMPTS_PER_DAY` тул эдгээр мөр хязгаарыг тооцоход хангалттай.
      nextAttemptAt: limited ? (quizNextAttemptAt(submitted.map((a) => a.submittedAt!))?.toISOString() ?? null) : null,
    };
  }

  private async openQuiz(viewer: LessonViewer, lessonId: string) {
    const opened = await this.access.open(lessonId, viewer);
    if (opened.lesson.type !== 'QUIZ') throw E.notAQuiz();
    return opened;
  }
}

/** Хэрэглэгч × lesson-ы advisory lock — шалгах + бичих нь атомар (зэрэг хүсэлтээр давахгүй). */
async function lock(tx: Prisma.TransactionClient, userId: string, lessonId: string): Promise<void> {
  const key = `quiz:${userId}:${lessonId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/** `maxAttempts` (илгээсэн оролдлогоор) — 409; илгээхэд нэмж хурдны хязгаар — 429. */
async function assertAttemptAllowed(
  db: Db,
  userId: string,
  lessonId: string,
  maxAttempts: number | null,
  atSubmit: boolean,
): Promise<void> {
  if (maxAttempts !== null) {
    const used = await db.quizAttempt.count({ where: { userId, lessonId, status: { not: 'IN_PROGRESS' } } });
    if (used >= maxAttempts) throw E.maxAttemptsReached(maxAttempts);
  }
  if (atSubmit) {
    const rows = await db.quizAttempt.findMany({
      where: { userId, lessonId, submittedAt: { not: null } },
      orderBy: { submittedAt: 'desc' },
      take: QUIZ_ATTEMPTS_PER_DAY,
      select: { submittedAt: true },
    });
    const next = quizNextAttemptAt(rows.map((r) => r.submittedAt!));
    if (next) throw E.quizRateLimited(next);
  }
}

function inProgressView(a: Pick<QuizAttempt, 'id' | 'answers' | 'order' | 'createdAt'>): QuizInProgressView {
  return {
    id: a.id,
    answers: (a.answers ?? []) as unknown as QuizAnswerV2[],
    order: (a.order ?? null) as unknown as QuizAttemptOrder | null,
    startedAt: a.createdAt.toISOString(),
  };
}

export function attemptView(a: QuizAttempt): QuizAttemptView {
  return {
    id: a.id,
    status: a.status,
    correctCount: a.correctCount ?? 0,
    questionCount: a.questionCount ?? 0,
    scorePercent: a.scorePercent ?? 0,
    passed: a.passed ?? false,
    earnedPoints: a.earnedPoints,
    maxPoints: a.maxPoints,
    createdAt: a.createdAt.toISOString(),
    submittedAt: a.submittedAt?.toISOString() ?? null,
    gradedAt: a.gradedAt?.toISOString() ?? null,
    releasedAt: a.releasedAt?.toISOString() ?? null,
  };
}

/**
 * Learner-т харуулах оролдлого: өөрийн хариулт + settings-ийн дагуу асуулт бүрийн үр дүн, илгээх үеийн quiz.
 * Зөв хариу (түлхүүр) зөвхөн `showCorrect` зөвшөөрсөн үед; оноо нээгдээгүй (manual / pending) бол үр дүнгүй.
 */
export function learnerAttemptView(a: QuizAttempt): QuizAttemptView {
  const base = { ...attemptView(a), answers: (a.answers ?? []) as unknown as QuizAnswerV2[], results: null, quizSnapshot: null };
  if (!a.quizSnapshot) return base;
  const snapshot = asQuizV2(a.quizSnapshot);
  const { settings } = snapshot;
  const released = a.status === 'GRADED' && (settings.releaseMode === 'immediate' || a.releasedAt !== null);
  const canShowCorrect = released && (settings.showCorrect === 'always' || (settings.showCorrect === 'afterPass' && a.passed === true));
  const showResults = released && (settings.showMissed || settings.showPoints || canShowCorrect);
  return {
    ...base,
    results: showResults ? ((a.results ?? null) as unknown as QuizQuestionResult[] | null) : null,
    quizSnapshot: canShowCorrect ? snapshot : toQuizViewV2(snapshot),
  };
}
