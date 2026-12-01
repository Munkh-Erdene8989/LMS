import type { Prisma } from '@lms/db';
import type { QuizQuestionResult, StoredQuizV2 } from '@lms/shared';
import { grantRoleByIdentifier } from '../src/admin/roles';
import { QuizGradingService } from '../src/learning/quiz-grading.service';
import { createTestApp, loginByEmail, type TestApp } from './harness';

jest.setTimeout(180_000);

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

// ---------------------------------------------------------------------------
// Fixture-ууд: курс, quiz lesson, оролдлого DB-д шууд (илгээх урсгал ticket 50-ийн хариуцлага).
// ---------------------------------------------------------------------------

const Q_SINGLE = '00000000-0000-4000-8000-0000000000a1';
const Q_PARA = '00000000-0000-4000-8000-0000000000a2';
const Q_SHORT = '00000000-0000-4000-8000-0000000000a3';
const Q_FILE = '00000000-0000-4000-8000-0000000000a4';
const OPT_A = '00000000-0000-4000-8000-0000000000b1';
const OPT_B = '00000000-0000-4000-8000-0000000000b2';
const SECTION = '00000000-0000-4000-8000-0000000000c1';

const base = { description: '', required: false, media: null, feedback: { correct: '', incorrect: '' } };

function quiz(releaseMode: 'immediate' | 'manual' = 'immediate', correct = OPT_A): StoredQuizV2 {
  return {
    version: 2,
    settings: {
      passPercent: 50,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      releaseMode,
      showMissed: true,
      showCorrect: 'always',
      showPoints: true,
    },
    sections: [{ id: SECTION, title: 'Нэг', description: '', media: null, next: { kind: 'submit' } }],
    questions: [
      {
        ...base,
        id: Q_SINGLE,
        sectionId: SECTION,
        type: 'single',
        text: 'Сонголт',
        points: 2,
        options: [
          { id: OPT_A, text: 'A', media: null, goToSectionId: null },
          { id: OPT_B, text: 'B', media: null, goToSectionId: null },
        ],
        correctOptionIds: [correct],
      },
      { ...base, id: Q_PARA, sectionId: SECTION, type: 'paragraph', text: 'Эссэ', points: 10, maxLength: 1000 },
      { ...base, id: Q_SHORT, sectionId: SECTION, type: 'short', text: 'Богино', points: 4, acceptedAnswers: ['x'], numericTolerance: null, gradingMode: 'manual' },
    ],
  };
}

async function user(email: string, role?: 'TEACHER' | 'ADMIN') {
  const s = await loginByEmail(t, email);
  if (role) await grantRoleByIdentifier(t.prisma, email, role);
  return s;
}

let seq = 0;
async function setup(opts: { releaseMode?: 'immediate' | 'manual'; visibility?: 'PUBLIC' | 'PRIVATE' } = {}) {
  const teacher = await user(`teacher${++seq}@example.mn`, 'TEACHER');
  const learner = await user(`learner${seq}@example.mn`);
  const course = await t.prisma.course.create({
    data: {
      teacherId: teacher.user.id,
      title: `Курс ${seq}`,
      priceCredits: 10,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      visibility: opts.visibility ?? 'PUBLIC',
      sections: { create: { title: '1-р бүлэг', position: 0 } },
    },
    include: { sections: true },
  });
  const q = quiz(opts.releaseMode);
  const lesson = await t.prisma.lesson.create({
    data: {
      courseId: course.id,
      sectionId: course.sections[0]!.id,
      title: 'Тест',
      type: 'QUIZ',
      position: 0,
      priceCredits: 5,
      reviewStatus: 'APPROVED',
      content: q as unknown as Prisma.InputJsonValue,
    },
  });
  return { teacher, learner, course, lesson, quiz: q };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Single зөв (2/2), paragraph + short хүлээгдэж буй — нийт max = 16. */
async function pendingAttempt(s: Setup, extra: { fileKey?: string } = {}) {
  const results: QuizQuestionResult[] = [
    { questionId: Q_SINGLE, pointsAwarded: 2, maxPoints: 2, needsReview: false, comment: '' },
    { questionId: Q_PARA, pointsAwarded: 0, maxPoints: 10, needsReview: true, comment: '' },
    { questionId: Q_SHORT, pointsAwarded: 0, maxPoints: 4, needsReview: true, comment: '' },
  ];
  const answers: Prisma.InputJsonValue = [
    { questionId: Q_SINGLE, optionIds: [OPT_A] },
    { questionId: Q_PARA, text: 'Урт хариулт', ...(extra.fileKey ? { fileKeys: [extra.fileKey] } : {}) },
    { questionId: Q_SHORT, text: 'y' },
  ];
  return t.prisma.quizAttempt.create({
    data: {
      userId: s.learner.user.id,
      lessonId: s.lesson.id,
      courseId: s.course.id,
      answers,
      correctCount: 1,
      questionCount: 3,
      scorePercent: 12,
      passPercent: 50,
      passed: false,
      status: 'PENDING_REVIEW',
      quizSnapshot: s.quiz as unknown as Prisma.InputJsonValue,
      results: results as unknown as Prisma.InputJsonValue,
      earnedPoints: 2,
      maxPoints: 16,
      submittedAt: new Date(),
    },
  });
}

const gradeBody = (...g: [string, number, string?][]) => ({ grades: g.map(([questionId, points, comment]) => ({ questionId, points, comment })) });
const post = (a: Awaited<ReturnType<typeof user>>, path: string, body: object = {}) => a.agent.post(path).send(body);
const notes = (userId: string, type: string) => t.prisma.notification.findMany({ where: { userId, type } });

// ---------------------------------------------------------------------------

describe('эрх', () => {
  it('курсийн эзэн багш, админ шалгана; өөр багш 404; суралцагч 403', async () => {
    const s = await setup();
    const a = await pendingAttempt(s);
    const other = await user('other@example.mn', 'TEACHER');
    const admin = await user('admin@example.mn', 'ADMIN');

    await s.teacher.agent.get(`/teacher/quiz-reviews/${a.id}`).expect(200);
    await admin.agent.get(`/teacher/quiz-reviews/${a.id}`).expect(200);
    await other.agent.get(`/teacher/quiz-reviews/${a.id}`).expect(404);
    await post(other, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 5])).expect(404);
    await post(other, `/teacher/lessons/${s.lesson.id}/quiz/rescore`).expect(404);
    await s.learner.agent.get(`/teacher/quiz-reviews/${a.id}`).expect(403);
    await s.learner.agent.get('/teacher/quiz-reviews').expect(403);
    expect(await t.prisma.quizGradeEvent.count()).toBe(0);
  });

  it('private курс: эзэн (house teacher) болон админ шалгана, бусад багш 404', async () => {
    const s = await setup({ visibility: 'PRIVATE' });
    const a = await pendingAttempt(s);
    const other = await user('other@example.mn', 'TEACHER');
    const admin = await user('admin@example.mn', 'ADMIN');
    await post(other, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 5])).expect(404);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 5])).expect(200);
    await post(admin, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_SHORT, 1])).expect(200);
  });

  it('IN_PROGRESS оролдлого шалгагдахгүй (404)', async () => {
    const s = await setup();
    const a = await pendingAttempt(s);
    await t.prisma.quizAttempt.update({ where: { id: a.id }, data: { status: 'IN_PROGRESS' } });
    await s.teacher.agent.get(`/teacher/quiz-reviews/${a.id}`).expect(404);
  });
});

describe('дараалал', () => {
  it('зөвхөн өөрийн курсийн PENDING_REVIEW; pendingCount badge; админ бүгдийг', async () => {
    const s1 = await setup();
    const s2 = await setup();
    const a1 = await pendingAttempt(s1);
    await pendingAttempt(s2);
    const graded = await pendingAttempt(s1);
    await t.prisma.quizAttempt.update({ where: { id: graded.id }, data: { status: 'GRADED', gradedAt: new Date() } });

    const q1 = (await s1.teacher.agent.get('/teacher/quiz-reviews').expect(200)).body;
    expect(q1.pendingCount).toBe(1);
    expect(q1.items).toHaveLength(1);
    expect(q1.items[0]).toMatchObject({ attemptId: a1.id, pendingQuestionCount: 2, lesson: { id: s1.lesson.id } });

    const admin = await user('admin@example.mn', 'ADMIN');
    expect((await admin.agent.get('/teacher/quiz-reviews').expect(200)).body.pendingCount).toBe(2);
  });
});

describe('pending → graded', () => {
  it('бүх needsReview шалгагдмагц GRADED, оноо, audit, learner мэдэгдэл, явц', async () => {
    const s = await setup();
    const a = await pendingAttempt(s);

    const first = (await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 8, 'Сайн'])).expect(200)).body;
    expect(first.status).toBe('PENDING_REVIEW');
    expect(first.gradedAt).toBeNull();
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(0);

    const done = (await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_SHORT, 4])).expect(200)).body;
    // 2 + 8 + 4 = 14 / 16 → floor(87.5) = 87
    expect(done).toMatchObject({ status: 'GRADED', earnedPoints: 14, maxPoints: 16, scorePercent: 87, passed: true });
    expect(done.gradedAt).not.toBeNull();
    expect(done.releasedAt).not.toBeNull();
    expect(done.questions.find((q: { id: string }) => q.id === Q_PARA).result).toMatchObject({ pointsAwarded: 8, needsReview: false, comment: 'Сайн' });

    const events = await t.prisma.quizGradeEvent.findMany({ orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => [e.questionId, e.fromPoints, e.toPoints, e.actorId])).toEqual([
      [Q_PARA, null, 8, s.teacher.user.id],
      [Q_SHORT, null, 4, s.teacher.user.id],
    ]);

    const n = await notes(s.learner.user.id, 'QUIZ_GRADED');
    expect(n).toHaveLength(1);
    expect(n[0]!.params).toMatchObject({ score: 87 });
    const row = await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } });
    expect(row).toMatchObject({ status: 'GRADED', scorePercent: 87, passed: true });
    const progress = await t.prisma.lessonProgress.findUniqueOrThrow({
      where: { userId_lessonId: { userId: s.learner.user.id, lessonId: s.lesson.id } },
    });
    expect(progress.bestScorePercent).toBe(87);
    expect(progress.completedAt).not.toBeNull();
    // Дараалалаас гарсан
    expect((await s.teacher.agent.get('/teacher/quiz-reviews').expect(200)).body.pendingCount).toBe(0);
  });

  it('буруу оноо: дээд хязгаараас их, дахин давтсан, байхгүй асуулт → 400, юу ч бичигдэхгүй', async () => {
    const s = await setup();
    const a = await pendingAttempt(s);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 11])).expect(400);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 1], [Q_PARA, 2])).expect(400);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody(['nope', 1])).expect(400);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 1.5])).expect(400);
    expect(await t.prisma.quizGradeEvent.count()).toBe(0);
    expect((await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } })).status).toBe('PENDING_REVIEW');
  });

  it('файл хариултын signed URL-ыг дэлгэрэнгүйд буцаана', async () => {
    const s = await setup();
    const key = `quiz/${s.lesson.id}/${s.learner.user.id}/a.pdf`;
    t.storage.put('private', key, { size: 100, contentType: 'application/pdf' });
    const a = await pendingAttempt(s, { fileKey: key });
    const d = (await s.teacher.agent.get(`/teacher/quiz-reviews/${a.id}`).expect(200)).body;
    const para = d.questions.find((q: { id: string }) => q.id === Q_PARA);
    expect(para.answer.text).toBe('Урт хариулт');
    expect(para.files).toHaveLength(1);
    expect(para.files[0]).toMatchObject({ key, expiresInSeconds: 600 });
    expect(typeof para.files[0].url).toBe('string');
  });
});

describe('releaseMode: manual', () => {
  it('GRADED болсон ч learner-т гараагүй; release хийхэд мэдэгдэл', async () => {
    const s = await setup({ releaseMode: 'manual' });
    const a = await pendingAttempt(s);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/release`).expect(409); // хараахан GRADED биш

    const done = (await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 10], [Q_SHORT, 4])).expect(200)).body;
    expect(done.status).toBe('GRADED');
    expect(done.releasedAt).toBeNull();
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(0);

    const released = (await post(s.teacher, `/teacher/quiz-reviews/${a.id}/release`).expect(200)).body;
    expect(released.releasedAt).not.toBeNull();
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(1);
    // Давтан гаргахад давхар мэдэгдэл үгүй
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/release`).expect(200);
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(1);
  });

  it('lesson-ий бүх GRADED оролдлогыг нэг дор гаргана', async () => {
    const s = await setup({ releaseMode: 'manual' });
    const a = await pendingAttempt(s);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 10], [Q_SHORT, 4])).expect(200);
    const r = (await post(s.teacher, `/teacher/lessons/${s.lesson.id}/quiz/release`).expect(200)).body;
    expect(r.releasedCount).toBe(1);
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(1);
  });
});

describe('regrade', () => {
  it('GRADED хариултын оноог өөрчилнө: audit (from → to), learner мэдэгдэл, явц; сертификат буцахгүй', async () => {
    const s = await setup();
    const a = await pendingAttempt(s);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 10], [Q_SHORT, 4])).expect(200); // 16/16 = 100
    await t.prisma.certificate.create({
      data: {
        code: 'ABCDEFGHJK234567',
        userId: s.learner.user.id,
        courseId: s.course.id,
        recipientName: 'Суралцагч',
        courseTitle: 'Курс',
        teacherName: 'Багш',
        quizAveragePercent: 100,
        lessonCount: 1,
      },
    });

    // Автомат асуултын оноог ч өөрчилж болно
    const r = (await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 0, 'Хуулсан'], [Q_SINGLE, 0])).expect(200)).body;
    // 0 + 0 + 4 = 4 / 16 → 25
    expect(r).toMatchObject({ status: 'GRADED', scorePercent: 25, passed: false, earnedPoints: 4 });

    const events = await t.prisma.quizGradeEvent.findMany({ orderBy: [{ createdAt: 'asc' }, { questionId: 'asc' }] });
    expect(events).toHaveLength(4);
    const regrades = events.slice(2);
    expect(regrades.map((e) => [e.questionId, e.fromPoints, e.toPoints, e.comment]).sort()).toEqual(
      [
        [Q_PARA, 10, 0, 'Хуулсан'],
        [Q_SINGLE, 2, 0, null],
      ].sort(),
    );

    const changed = await notes(s.learner.user.id, 'QUIZ_REGRADED');
    expect(changed).toHaveLength(1);
    expect(changed[0]!.params).toMatchObject({ score: 25 });
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(1);

    const progress = await t.prisma.lessonProgress.findUniqueOrThrow({
      where: { userId_lessonId: { userId: s.learner.user.id, lessonId: s.lesson.id } },
    });
    expect(progress.bestScorePercent).toBe(25);
    expect(await t.prisma.certificate.count({ where: { userId: s.learner.user.id } })).toBe(1);
  });

  it('manual горимд гаргаагүй оролдлогын regrade learner-т мэдэгдэхгүй', async () => {
    const s = await setup({ releaseMode: 'manual' });
    const a = await pendingAttempt(s);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 10], [Q_SHORT, 4])).expect(200);
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 5])).expect(200);
    expect(await notes(s.learner.user.id, 'QUIZ_REGRADED')).toHaveLength(0);
    expect(await notes(s.learner.user.id, 'QUIZ_GRADED')).toHaveLength(0);
  });
});

describe('дахин оноолох (rescore)', () => {
  it('шинэ түлхүүрээр автомат хэсэг шинэчлэгдэнэ, гараар өгсөн оноо хэвээр, snapshot шинэчлэгдэнэ', async () => {
    const s = await setup();
    const a = await pendingAttempt(s); // single зөв (A) = 2
    await post(s.teacher, `/teacher/quiz-reviews/${a.id}/grade`, gradeBody([Q_PARA, 7], [Q_SHORT, 3])).expect(200); // 12/16 = 75
    // Багш түлхүүрийг B болгож засав
    await t.prisma.lesson.update({ where: { id: s.lesson.id }, data: { content: quiz('immediate', OPT_B) as unknown as Prisma.InputJsonValue } });

    const r = (await post(s.teacher, `/teacher/lessons/${s.lesson.id}/quiz/rescore`).expect(200)).body;
    expect(r).toEqual({ rescoredCount: 1, changedCount: 1 });

    const row = await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } });
    // single 0 + эссэ 7 + богино 3 (гараар) = 10 / 16 → 62
    expect(row).toMatchObject({ status: 'GRADED', earnedPoints: 10, maxPoints: 16, scorePercent: 62, passed: true });
    const snap = row.quizSnapshot as unknown as StoredQuizV2;
    expect(snap.questions[0]).toMatchObject({ correctOptionIds: [OPT_B] });
    const results = row.results as unknown as QuizQuestionResult[];
    expect(results.find((x) => x.questionId === Q_PARA)).toMatchObject({ pointsAwarded: 7, needsReview: false });
    expect(await notes(s.learner.user.id, 'QUIZ_REGRADED')).toHaveLength(1);
  });

  it('өөрчлөлтгүй бол changedCount 0, мэдэгдэлгүй; PENDING оролдлого pending хэвээр; эрхгүй 404', async () => {
    const s = await setup();
    await pendingAttempt(s);
    const r = (await post(s.teacher, `/teacher/lessons/${s.lesson.id}/quiz/rescore`).expect(200)).body;
    expect(r).toEqual({ rescoredCount: 1, changedCount: 0 });
    expect((await t.prisma.quizAttempt.findFirstOrThrow()).status).toBe('PENDING_REVIEW');
    expect(await t.prisma.notification.count({ where: { type: 'QUIZ_REGRADED' } })).toBe(0);
    await post(s.learner, `/teacher/lessons/${s.lesson.id}/quiz/rescore`).expect(403);
  });
});

describe('багшид мэдэгдэх', () => {
  it('"шалгах хариулт ирлээ" — зөвхөн PENDING_REVIEW оролдлогод, курсийн багшид', async () => {
    const s = await setup();
    const a = await pendingAttempt(s);
    const svc = t.app.get(QuizGradingService);
    await svc.notifyReviewRequested(a.id);
    const n = await notes(s.teacher.user.id, 'QUIZ_REVIEW_REQUESTED');
    expect(n).toHaveLength(1);
    expect(n[0]!.link).toBe(`/teacher/quiz-reviews/${a.id}`);

    await t.prisma.quizAttempt.update({ where: { id: a.id }, data: { status: 'GRADED', gradedAt: new Date() } });
    await svc.notifyReviewRequested(a.id);
    expect(await notes(s.teacher.user.id, 'QUIZ_REVIEW_REQUESTED')).toHaveLength(1);
  });
});
