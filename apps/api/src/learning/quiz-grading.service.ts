import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type QuizAttempt } from '@lms/db';
import {
  QUIZ_FILE_URL_TTL_SECONDS,
  QUIZ_REVIEW_QUEUE_MAX,
  scoreQuizV2,
  type QuizAnswerV2,
  type QuizGradeEventView,
  type QuizGradeInput,
  type QuizQuestion,
  type QuizQuestionResult,
  type QuizRescoreResult,
  type QuizReviewAttemptView,
  type QuizReviewQueue,
  type QuizReviewQuestionView,
  type StoredQuizV2,
} from '@lms/shared';
import { STORAGE, type StorageAdapter } from '../adapters/storage';
import { staffRole, type LessonViewer } from '../catalog/lesson-access';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CertificatesService } from './certificates.service';
import { LearningErrors as E } from './errors';

const attemptInclude = {
  user: { select: { id: true, name: true } },
  lesson: { select: { id: true, title: true, content: true } },
  course: { select: { id: true, title: true, teacherId: true } },
} as const satisfies Prisma.QuizAttemptInclude;

type AttemptRow = Prisma.QuizAttemptGetPayload<{ include: typeof attemptInclude }>;

/** Мэдэгдэл явуулах хойшлуулсан үйлдэл (транзакц commit хийсний дараа). */
interface Outbox {
  learnerNotices: { attempt: AttemptRow; kind: 'QUIZ_GRADED' | 'QUIZ_REGRADED'; scorePercent: number }[];
  progress: { userId: string; lessonId: string; courseId: string }[];
}

/**
 * Quiz гараар шалгах (ticket 51, story 95).
 *
 * - Эрх: курсийн эзэн багш (private курсэд house teacher нь эзэн) болон админ — `staffRole`. Бусдад 404.
 * - Дараалал: `PENDING_REVIEW` оролдлогууд; бүх `needsReview` шалгагдмагц `GRADED` + `gradedAt`.
 *   `releaseMode: 'manual'` бол learner-т оноо "оноо гаргах" хүртэл харагдахгүй (`releasedAt` null), мэдэгдэл явахгүй.
 * - Regrade: аль ч асуултын оноог дахин өөрчилнө; өөрчлөлт бүр `quiz_grade_events`-д. Олгосон сертификат буцахгүй.
 * - "Дахин оноолох" (`rescore`): одоогийн quiz түлхүүрээр автомат хэсгийг дахин бодно; багшийн гараар өгсөн
 *   (audit-д мөртэй) асуултын оноо хэвээр.
 */
@Injectable()
export class QuizGradingService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE) private readonly storage: StorageAdapter,
    private readonly notifications: NotificationsService,
    private readonly certificates: CertificatesService,
  ) {}

  // ---- дараалал / дэлгэрэнгүй ----------------------------------------------------

  async queue(viewer: LessonViewer, opts: { courseId?: string; limit?: number }): Promise<QuizReviewQueue> {
    const where: Prisma.QuizAttemptWhereInput = {
      status: 'PENDING_REVIEW',
      ...(viewer.roles.includes('ADMIN') ? {} : { course: { teacherId: viewer.id } }),
    };
    const limit = Math.min(opts.limit ?? QUIZ_REVIEW_QUEUE_MAX, QUIZ_REVIEW_QUEUE_MAX);
    const [rows, pendingCount] = await Promise.all([
      this.prisma.quizAttempt.findMany({
        where: { ...where, ...(opts.courseId ? { courseId: opts.courseId } : {}) },
        orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
        include: attemptInclude,
        take: limit,
      }),
      this.prisma.quizAttempt.count({ where }),
    ]);
    return {
      items: rows.map((r) => ({
        attemptId: r.id,
        learner: { id: r.user.id, name: r.user.name },
        lesson: { id: r.lesson.id, title: r.lesson.title },
        course: { id: r.course.id, title: r.course.title },
        submittedAt: (r.submittedAt ?? r.createdAt).toISOString(),
        pendingQuestionCount: resultsOf(r).filter((x) => x.needsReview).length,
      })),
      pendingCount,
    };
  }

  async detail(viewer: LessonViewer, attemptId: string): Promise<QuizReviewAttemptView> {
    const attempt = await this.load(this.prisma, viewer, attemptId);
    return this.view(attempt);
  }

  // ---- оноо өгөх / regrade -----------------------------------------------------------

  async grade(viewer: LessonViewer, attemptId: string, input: QuizGradeInput): Promise<QuizReviewAttemptView> {
    const outbox: Outbox = { learnerNotices: [], progress: [] };
    await this.prisma.$transaction(async (tx) => {
      await lockAttempt(tx, attemptId);
      const attempt = await this.load(tx, viewer, attemptId);
      const quiz = snapshotOf(attempt);
      const results = resultsOf(attempt);
      const seen = new Set<string>();
      const events: Prisma.QuizGradeEventCreateManyInput[] = [];

      for (const g of input.grades) {
        const r = results.find((x) => x.questionId === g.questionId);
        if (!r || seen.has(g.questionId)) throw E.invalidGrade('Асуулт олдсонгүй эсвэл давхардсан байна.');
        seen.add(g.questionId);
        if (!Number.isInteger(g.points) || g.points < 0 || g.points > r.maxPoints) throw E.invalidScore(r.maxPoints);
        events.push({
          attemptId,
          questionId: r.questionId,
          actorId: viewer.id,
          fromPoints: r.needsReview ? null : r.pointsAwarded,
          toPoints: g.points,
          comment: g.comment?.trim() || null,
        });
        r.pointsAwarded = g.points;
        r.needsReview = false;
        if (g.comment !== undefined) r.comment = g.comment.trim();
      }
      await tx.quizGradeEvent.createMany({ data: events });
      await this.persist(tx, attempt, quiz, results, outbox, { notifyLearner: true });
    });
    await this.afterCommit(outbox);
    return this.detail(viewer, attemptId);
  }

  /** Нэг оролдлогын оноог learner-т гаргах (`releaseMode: manual`). Зөвхөн `GRADED`. */
  async release(viewer: LessonViewer, attemptId: string): Promise<QuizReviewAttemptView> {
    const outbox: Outbox = { learnerNotices: [], progress: [] };
    await this.prisma.$transaction(async (tx) => {
      await lockAttempt(tx, attemptId);
      const attempt = await this.load(tx, viewer, attemptId);
      if (attempt.status !== 'GRADED') throw E.notGraded();
      if (attempt.releasedAt) return;
      await tx.quizAttempt.update({ where: { id: attemptId }, data: { releasedAt: new Date() } });
      outbox.learnerNotices.push({ attempt, kind: 'QUIZ_GRADED', scorePercent: attempt.scorePercent ?? 0 });
    });
    await this.afterCommit(outbox);
    return this.detail(viewer, attemptId);
  }

  /** Lesson-ий бүх `GRADED`, гаргаагүй оролдлогын оноог гаргана. */
  async releaseAll(viewer: LessonViewer, lessonId: string): Promise<{ releasedCount: number }> {
    const lesson = await this.lessonFor(viewer, lessonId);
    const rows = await this.prisma.quizAttempt.findMany({
      where: { lessonId: lesson.id, status: 'GRADED', releasedAt: null },
      select: { id: true },
    });
    for (const r of rows) await this.release(viewer, r.id);
    return { releasedCount: rows.length };
  }

  // ---- дахин оноолох ------------------------------------------------------------------

  async rescore(viewer: LessonViewer, lessonId: string): Promise<QuizRescoreResult> {
    const lesson = await this.lessonFor(viewer, lessonId);
    const quiz = lesson.content as unknown as StoredQuizV2;
    if (lesson.type !== 'QUIZ' || quiz?.version !== 2) throw E.notAQuiz();

    const outbox: Outbox = { learnerNotices: [], progress: [] };
    let rescored = 0;
    let changed = 0;
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`quiz-rescore:${lesson.id}`}, 0))`;
        const attempts = await tx.quizAttempt.findMany({
          where: { lessonId: lesson.id, status: { in: ['PENDING_REVIEW', 'GRADED'] } },
          include: attemptInclude,
        });
        const manual = await manualQuestions(tx, attempts.map((a) => a.id));
        for (const attempt of attempts) {
          rescored++;
          const old = resultsOf(attempt);
          const locked = manual.get(attempt.id) ?? new Set<string>();
          const oldById = new Map(old.map((r) => [r.questionId, r]));
          const fresh = scoreQuizV2(quiz, answersOf(attempt));
          const merged = fresh.results.map((r): QuizQuestionResult => {
            const prev = oldById.get(r.questionId);
            if (prev && locked.has(r.questionId)) {
              return { ...r, pointsAwarded: Math.min(prev.pointsAwarded, r.maxPoints), needsReview: false, comment: prev.comment };
            }
            return { ...r, comment: prev?.comment ?? '' };
          });
          const before = { earned: attempt.earnedPoints, status: attempt.status };
          const after = await this.persist(tx, attempt, quiz, merged, outbox, { notifyLearner: false });
          if (before.earned !== after.earnedPoints || before.status !== after.status) {
            changed++;
            if (after.releasedAt) outbox.learnerNotices.push({ attempt, kind: 'QUIZ_REGRADED', scorePercent: after.scorePercent ?? 0 });
          }
        }
      },
      { timeout: 60_000 },
    );
    await this.afterCommit(outbox);
    return { rescoredCount: rescored, changedCount: changed };
  }

  // ---- багшид мэдэгдэх (илгээх урсгалаас дуудна) ------------------------------------------

  /** Оролдлого `PENDING_REVIEW` болмогц (ticket 50-ийн submit) багшид "шалгах хариулт ирлээ". */
  async notifyReviewRequested(attemptId: string): Promise<void> {
    const a = await this.prisma.quizAttempt.findUnique({ where: { id: attemptId }, include: attemptInclude });
    if (!a || a.status !== 'PENDING_REVIEW') return;
    await this.notifications.notify({
      userId: a.course.teacherId,
      type: 'QUIZ_REVIEW_REQUESTED',
      params: { learner: a.user.name ?? '', title: a.lesson.title, course: a.course.title },
      link: `/teacher/quiz-reviews/${a.id}`,
    });
  }

  // ---- дотоод ------------------------------------------------------------------------

  /**
   * Үр дүнгээр оролдлогыг шинэчилнэ: нийлбэр оноо, төлөв (`PENDING_REVIEW` ↔ `GRADED`), `gradedAt`, `releasedAt`
   * (immediate горимд шалгагдмагц), snapshot ба тэнцэх оноо.
   */
  private async persist(
    tx: Prisma.TransactionClient,
    attempt: AttemptRow,
    quiz: StoredQuizV2,
    results: QuizQuestionResult[],
    outbox: Outbox,
    opts: { notifyLearner: boolean },
  ): Promise<QuizAttempt> {
    const earned = results.reduce((n, r) => n + r.pointsAwarded, 0);
    const max = results.reduce((n, r) => n + r.maxPoints, 0);
    const scorePercent = max === 0 ? 0 : Math.floor((earned * 100) / max);
    const pending = results.some((r) => r.needsReview);
    const passed = max === 0 || scorePercent >= quiz.settings.passPercent;
    const now = new Date();
    const status = pending ? 'PENDING_REVIEW' : 'GRADED';
    const gradedAt = pending ? null : (attempt.gradedAt ?? now);
    const releasedAt = !pending && !attempt.releasedAt && quiz.settings.releaseMode === 'immediate' ? now : attempt.releasedAt;
    const row = await tx.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        status,
        results: results as unknown as Prisma.InputJsonValue,
        quizSnapshot: quiz as unknown as Prisma.InputJsonValue,
        earnedPoints: earned,
        maxPoints: max,
        scorePercent,
        passPercent: quiz.settings.passPercent,
        passed,
        gradedAt,
        releasedAt,
      },
    });
    outbox.progress.push({ userId: attempt.userId, lessonId: attempt.lessonId, courseId: attempt.courseId });
    if (opts.notifyLearner && releasedAt) {
      outbox.learnerNotices.push({ attempt, kind: attempt.releasedAt ? 'QUIZ_REGRADED' : 'QUIZ_GRADED', scorePercent });
    }
    return row;
  }

  /** Commit-ын дараа: явц (хамгийн өндөр `GRADED` оноо), сертификат, learner-ийн мэдэгдэл. */
  private async afterCommit(outbox: Outbox): Promise<void> {
    const seen = new Set<string>();
    for (const p of outbox.progress) {
      const key = `${p.userId}:${p.lessonId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const passed = await this.syncProgress(p);
      if (passed) await this.certificates.issueIfEligible(p.userId, p.courseId);
    }
    const noticed = new Set<string>();
    for (const n of outbox.learnerNotices) {
      const key = `${n.attempt.id}:${n.kind}`;
      if (noticed.has(key)) continue;
      noticed.add(key);
      await this.notifications.notify({
        userId: n.attempt.userId,
        type: n.kind,
        params: { title: n.attempt.lesson.title, course: n.attempt.course.title, score: n.scorePercent },
        link: `/courses/${n.attempt.courseId}/lessons/${n.attempt.lessonId}`,
      });
    }
  }

  /**
   * Явцын `bestScorePercent` = `GRADED` оролдлогуудын хамгийн өндөр (regrade-ээр буурч ч болно); тэнцсэн `GRADED`
   * оролдлого байвал lesson дууссан. Дууссан огноог буцаахгүй. Тэнцсэн эсэхийг буцаана.
   */
  private async syncProgress(p: { userId: string; lessonId: string; courseId: string }): Promise<boolean> {
    const graded = await this.prisma.quizAttempt.findMany({
      where: { userId: p.userId, lessonId: p.lessonId, status: 'GRADED' },
      select: { scorePercent: true, passed: true, maxPoints: true },
    });
    if (graded.length === 0) return false;
    const scored = graded.filter((g) => (g.maxPoints ?? 0) > 0).map((g) => g.scorePercent ?? 0);
    const best = scored.length ? Math.max(...scored) : null;
    const passed = graded.some((g) => g.passed);
    const now = new Date();
    const row = await this.prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: p.userId, lessonId: p.lessonId } },
      create: {
        userId: p.userId,
        lessonId: p.lessonId,
        courseId: p.courseId,
        bestScorePercent: best,
        completedAt: passed ? now : null,
        lastViewedAt: now,
      },
      update: { bestScorePercent: best },
    });
    if (passed && !row.completedAt) {
      await this.prisma.lessonProgress.updateMany({ where: { id: row.id, completedAt: null }, data: { completedAt: now } });
    }
    return passed;
  }

  private async lessonFor(viewer: LessonViewer, lessonId: string) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { course: { select: { teacherId: true } } },
    });
    if (!lesson || !staffRole(viewer, lesson.course.teacherId)) throw E.attemptNotFound();
    return lesson;
  }

  /** Оролдлогыг эрхийн шалгалттай ачаална (шалгагдах боломжтой төлөвтэй л). Бусад тохиолдолд 404. */
  private async load(db: Prisma.TransactionClient | PrismaService, viewer: LessonViewer, attemptId: string): Promise<AttemptRow> {
    const a = await db.quizAttempt.findUnique({ where: { id: attemptId }, include: attemptInclude });
    if (!a || !staffRole(viewer, a.course.teacherId)) throw E.attemptNotFound();
    if ((a.status !== 'PENDING_REVIEW' && a.status !== 'GRADED') || !a.quizSnapshot || !a.results) throw E.attemptNotFound();
    return a;
  }

  private async view(a: AttemptRow): Promise<QuizReviewAttemptView> {
    const quiz = snapshotOf(a);
    const answers = new Map(answersOf(a).map((x) => [x.questionId, x]));
    const byQ = new Map(quiz.questions.map((q) => [q.id, q]));
    const questions: QuizReviewQuestionView[] = [];
    for (const result of resultsOf(a)) {
      const q = byQ.get(result.questionId);
      if (!q) continue;
      const answer = answers.get(q.id) ?? null;
      const files = await Promise.all(
        (answer?.fileKeys ?? []).map(async (key) => ({
          key,
          url: await this.storage.signedDownloadUrl('private', key, QUIZ_FILE_URL_TTL_SECONDS),
          expiresInSeconds: QUIZ_FILE_URL_TTL_SECONDS,
        })),
      );
      questions.push({
        id: q.id,
        type: q.type,
        text: q.text,
        points: q.points,
        maxPoints: result.maxPoints,
        answer,
        key: keyOf(q),
        result,
        files,
      });
    }
    const events = await this.prisma.quizGradeEvent.findMany({
      where: { attemptId: a.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { actor: { select: { id: true, name: true } } },
    });
    const earned = a.earnedPoints ?? 0;
    return {
      attemptId: a.id,
      status: a.status as 'PENDING_REVIEW' | 'GRADED',
      learner: { id: a.user.id, name: a.user.name },
      lesson: { id: a.lesson.id, title: a.lesson.title },
      course: { id: a.course.id, title: a.course.title },
      releaseMode: quiz.settings.releaseMode,
      submittedAt: a.submittedAt?.toISOString() ?? null,
      gradedAt: a.gradedAt?.toISOString() ?? null,
      releasedAt: a.releasedAt?.toISOString() ?? null,
      earnedPoints: earned,
      maxPoints: a.maxPoints ?? 0,
      scorePercent: a.scorePercent ?? 0,
      passed: a.passed ?? false,
      questions,
      events: events.map(
        (e): QuizGradeEventView => ({
          id: e.id,
          questionId: e.questionId,
          actor: { id: e.actor.id, name: e.actor.name },
          fromPoints: e.fromPoints,
          toPoints: e.toPoints,
          comment: e.comment,
          createdAt: e.createdAt.toISOString(),
        }),
      ),
    };
  }
}

async function lockAttempt(tx: Prisma.TransactionClient, attemptId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM quiz_attempts WHERE id = ${attemptId}::uuid FOR UPDATE`;
}

/** Оролдлого бүрийн гараар шалгагдсан (audit-д мөртэй) асуултууд. */
async function manualQuestions(tx: Prisma.TransactionClient, attemptIds: string[]): Promise<Map<string, Set<string>>> {
  const rows = await tx.quizGradeEvent.findMany({
    where: { attemptId: { in: attemptIds } },
    select: { attemptId: true, questionId: true },
  });
  const map = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!map.has(r.attemptId)) map.set(r.attemptId, new Set());
    map.get(r.attemptId)!.add(r.questionId);
  }
  return map;
}

function snapshotOf(a: { quizSnapshot: Prisma.JsonValue }): StoredQuizV2 {
  return a.quizSnapshot as unknown as StoredQuizV2;
}

/** Мутац хийхэд тусдаа хуулбар (JSON-оос шинээр парс). */
function resultsOf(a: { results: Prisma.JsonValue }): QuizQuestionResult[] {
  return structuredClone((a.results ?? []) as unknown as QuizQuestionResult[]);
}

function answersOf(a: { answers: Prisma.JsonValue }): QuizAnswerV2[] {
  return (Array.isArray(a.answers) ? a.answers : []) as unknown as QuizAnswerV2[];
}

function keyOf(q: QuizQuestion): QuizReviewQuestionView['key'] {
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return { correctOptionIds: q.correctOptionIds };
    case 'short':
      return { acceptedAnswers: q.acceptedAnswers };
    case 'scale':
    case 'date':
    case 'time':
      return { correctValue: q.correctValue };
    case 'gridSingle':
    case 'gridMultiple':
      return { correct: q.correct };
    default:
      return {};
  }
}
