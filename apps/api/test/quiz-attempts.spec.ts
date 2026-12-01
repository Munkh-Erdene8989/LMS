import type { QuizQuestion, QuizSettings, StoredQuizV2 } from '@lms/shared';
import type { Prisma } from '@lms/db';
import { grantRoleByIdentifier } from '../src/admin/roles';
import { CREDIT_TX_OPTIONS, CreditsService } from '../src/credits/credits.service';
import { createTestApp, loginByEmail, type TestApp } from './harness';

jest.setTimeout(180_000);

/**
 * Ticket 50: Quiz attempt v2 — эхлэх (IN_PROGRESS) → autosave → илгээх (PENDING_REVIEW | GRADED), snapshot,
 * `maxAttempts` (зөвхөн илгээсэн), явц зөвхөн GRADED-аас, давхар IN_PROGRESS үүсэхгүй.
 */
let t: TestApp;
let credits: CreditsService;

beforeAll(async () => {
  t = await createTestApp();
  credits = t.app.get(CreditsService);
});
beforeEach(() => t.reset());
afterAll(() => t.close());

type Agent = Awaited<ReturnType<typeof loginByEmail>>['agent'];

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S1 = id(100);
const Q1 = id(1), Q1A = id(11), Q1B = id(12); // single, 2 оноо, зөв = B
const Q2 = id(2), Q2A = id(21), Q2B = id(22), Q2C = id(23); // multiple, 2 оноо, зөв = A + C
const Q3 = id(3); // short (auto), 1 оноо, зөв = "улаанбаатар"
const Q4 = id(4); // paragraph (гараар шалгана), 5 оноо

const base = { sectionId: S1, description: '', required: false, media: null, feedback: { correct: '', incorrect: '' } };
const q1: QuizQuestion = {
  ...base,
  id: Q1,
  type: 'single',
  text: '2 + 2 = ?',
  points: 2,
  options: [
    { id: Q1A, text: '3', media: null, goToSectionId: null },
    { id: Q1B, text: '4', media: null, goToSectionId: null },
  ],
  correctOptionIds: [Q1B],
};
const q2: QuizQuestion = {
  ...base,
  id: Q2,
  type: 'multiple',
  text: 'Тэгш тоо',
  points: 2,
  options: [
    { id: Q2A, text: '2', media: null },
    { id: Q2B, text: '3', media: null },
    { id: Q2C, text: '4', media: null },
  ],
  correctOptionIds: [Q2A, Q2C],
};
const q3: QuizQuestion = {
  ...base,
  id: Q3,
  type: 'short',
  text: 'Нийслэл',
  points: 1,
  acceptedAnswers: ['Улаанбаатар'],
  numericTolerance: null,
  gradingMode: 'auto',
};
const q4: QuizQuestion = { ...base, id: Q4, type: 'paragraph', text: 'Тайлбарла', points: 5, maxLength: 1000 };

function quiz(questions: QuizQuestion[], settings: Partial<QuizSettings> = {}): StoredQuizV2 {
  return {
    version: 2,
    settings: {
      passPercent: 60,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      releaseMode: 'immediate',
      showMissed: true,
      showCorrect: 'afterPass',
      showPoints: true,
      ...settings,
    },
    sections: [{ id: S1, title: 'Нэг', description: '', media: null, next: { kind: 'submit' } }],
    questions,
  };
}

async function teacher(email = 'teacher@example.mn') {
  const s = await loginByEmail(t, email);
  await grantRoleByIdentifier(t.prisma, email, 'TEACHER');
  return s;
}

async function learner(email = 'learner@example.mn') {
  const s = await loginByEmail(t, email);
  await t.prisma.$transaction((tx) => credits.grant(tx, { userId: s.user.id, credits: 100, source: 'ADMIN_ADJUST' }), CREDIT_TX_OPTIONS);
  return s;
}

/** Нийтлэгдсэн курс + нэг quiz lesson (DB-д шууд) + худалдан авсан learner. */
async function setup(content: StoredQuizV2, email = 'learner@example.mn') {
  const tch = await teacher();
  const course = await t.prisma.course.create({
    data: {
      teacherId: tch.user.id,
      title: 'Quiz v2 курс',
      priceCredits: 10,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      sections: { create: { title: '1', position: 0 } },
    },
    include: { sections: true },
  });
  const lesson = await t.prisma.lesson.create({
    data: {
      courseId: course.id,
      sectionId: course.sections[0]!.id,
      title: 'Тест',
      type: 'QUIZ',
      position: 0,
      priceCredits: 5,
      reviewStatus: 'APPROVED',
      content: content as unknown as Prisma.InputJsonValue,
    },
  });
  const u = await learner(email);
  await u.agent.post(`/purchases/lessons/${lesson.id}`).send({ confirmNoRefund: true, expectedCredits: 5 }).expect(201);
  return { tch, u, lessonId: lesson.id, courseId: course.id };
}

const base_ = (lessonId: string) => `/learning/lessons/${lessonId}/quiz/attempts`;
const start = (a: Agent, lessonId: string) => a.post(base_(lessonId)).send();
const save = (a: Agent, lessonId: string, attemptId: string, answers: unknown[]) =>
  a.patch(`${base_(lessonId)}/${attemptId}`).send({ answers });
const submit = (a: Agent, lessonId: string, attemptId: string) => a.post(`${base_(lessonId)}/${attemptId}/submit`).send();
/** Cooldown (30 сек)-д саад болохгүйн тулд өмнөх илгээлтүүдийг хуучруулна. */
const age = () =>
  t.prisma.$executeRaw`UPDATE quiz_attempts SET created_at = created_at - interval '25 hours', submitted_at = submitted_at - interval '25 hours'`;

const PERFECT = [
  { questionId: Q1, optionIds: [Q1B] },
  { questionId: Q2, optionIds: [Q2A, Q2C] },
  { questionId: Q3, text: '  УЛААНБААТАР ' },
];

describe('Эхлэх / үргэлжлүүлэх', () => {
  it('эхлэхэд IN_PROGRESS үүснэ; дахин эхлэхэд ижил оролдлого; зэрэг эхлүүлэхэд ч нэг л мөр', async () => {
    const { u, lessonId } = await setup(quiz([q1, q2, q3]));
    const first = (await start(u.agent, lessonId).expect(201)).body;
    expect(first).toMatchObject({ answers: [], order: null });
    const again = (await start(u.agent, lessonId).expect(201)).body;
    expect(again.id).toBe(first.id);

    const parallel = await Promise.all([1, 2, 3, 4].map(() => start(u.agent, lessonId)));
    expect(new Set(parallel.map((r) => r.body.id))).toEqual(new Set([first.id]));
    expect(await t.prisma.quizAttempt.count()).toBe(1);
    const row = await t.prisma.quizAttempt.findFirstOrThrow();
    expect(row).toMatchObject({ status: 'IN_PROGRESS', quizSnapshot: null, submittedAt: null });
  });

  it('lesson-ы төлөв IN_PROGRESS оролдлогыг (хариулттай) буцаана; attempts жагсаалтад ордоггүй', async () => {
    const { u, lessonId } = await setup(quiz([q1, q2, q3]));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1A] }]).expect(200);
    const state = (await u.agent.get(`/learning/lessons/${lessonId}`).expect(200)).body.quiz;
    expect(state.inProgress).toMatchObject({ id: a.id, answers: [{ questionId: Q1, optionIds: [Q1A] }] });
    expect(state).toMatchObject({ attempts: [], submittedCount: 0, bestScorePercent: null, maxAttempts: null });
  });

  it('shuffle тохиргоотой үед эхлэх үед дараалал хадгалагдаж, үргэлжлүүлэхэд хэвээр', async () => {
    const { u, lessonId } = await setup(quiz([q1, q2, q3], { shuffleQuestions: true, shuffleOptions: true }));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    expect([...a.order.questionIds].sort()).toEqual([Q1, Q2, Q3].sort());
    expect([...a.order.optionIds[Q2]].sort()).toEqual([Q2A, Q2B, Q2C].sort());
    expect(Object.keys(a.order.optionIds).sort()).toEqual([Q1, Q2].sort());
    const again = (await start(u.agent, lessonId).expect(201)).body;
    expect(again.order).toEqual(a.order);
  });

  it('эрхгүй хэрэглэгч 403, зочин 401, quiz биш lesson 400', async () => {
    const { lessonId, tch, courseId } = await setup(quiz([q1]));
    const stranger = await loginByEmail(t, 'stranger@example.mn');
    await start(stranger.agent, lessonId).expect(403);
    await t.http().post(base_(lessonId)).send().expect(401);
    expect(await t.prisma.quizAttempt.count()).toBe(0);

    const sec = await t.prisma.section.findFirstOrThrow({ where: { courseId } });
    const text = await t.prisma.lesson.create({
      data: { courseId, sectionId: sec.id, title: 'Текст', type: 'TEXT', position: 1, priceCredits: 5, reviewStatus: 'APPROVED', content: { markdown: 'x' }, isFreePreview: true },
    });
    expect((await start(tch.agent, text.id).expect(400)).body.code).toBe('NOT_A_QUIZ');
  });
});

describe('Autosave', () => {
  it('хариултыг бүтнээр нь солино; буруу хэлбэр 400, бусдын/байхгүй оролдлого 404', async () => {
    const { u, lessonId } = await setup(quiz([q1, q2, q3]));
    const a = (await start(u.agent, lessonId).expect(201)).body;

    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1A] }, { questionId: Q3, text: 'Дархан' }]).expect(200);
    await save(u.agent, lessonId, a.id, [{ questionId: Q2, optionIds: [Q2A] }]).expect(200);
    expect((await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } })).answers).toEqual([{ questionId: Q2, optionIds: [Q2A] }]);

    const bad = [
      [{ questionId: 'x', optionIds: [] }], // байхгүй асуулт
      [{ questionId: Q1, optionIds: [Q1A, Q1B] }], // нэг сонголттой асуултад олон
      [{ questionId: Q1, optionIds: [id(999)] }], // байхгүй сонголт
      [{ questionId: Q1, optionIds: [Q1A] }, { questionId: Q1, optionIds: [Q1B] }], // давхардал
    ];
    for (const answers of bad) expect((await save(u.agent, lessonId, a.id, answers).expect(400)).body.code).toBe('INVALID_ANSWERS');
    expect((await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } })).answers).toEqual([{ questionId: Q2, optionIds: [Q2A] }]);

    const other = await learner('other@example.mn');
    await other.agent.post(`/purchases/lessons/${lessonId}`).send({ confirmNoRefund: true, expectedCredits: 5 }).expect(201);
    await save(other.agent, lessonId, a.id, []).expect(404);
    await save(u.agent, lessonId, id(555), []).expect(404);
  });
});

describe('Илгээх', () => {
  it('бүгд автоматаар шалгагдах бол GRADED: snapshot, үр дүн, оноо, releasedAt; явц + дууссан', async () => {
    const content = quiz([q1, q2, q3]);
    const { u, lessonId } = await setup(content);
    const a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, PERFECT).expect(200);

    const res = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(res.attempt).toMatchObject({
      id: a.id,
      status: 'GRADED',
      earnedPoints: 5,
      maxPoints: 5,
      scorePercent: 100,
      passed: true,
      correctCount: 3,
      questionCount: 3,
    });
    expect(res.attempt.releasedAt).not.toBeNull();
    expect(res.progress).toMatchObject({ completed: true, bestScorePercent: 100 });
    expect(res.quiz).toMatchObject({ bestScorePercent: 100, passed: true, submittedCount: 1, inProgress: null });
    expect(res.quiz.attempts).toHaveLength(1);

    const row = await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.status).toBe('GRADED');
    expect(row.quizSnapshot).toEqual(content);
    expect(row.results).toEqual([
      { questionId: Q1, pointsAwarded: 2, maxPoints: 2, needsReview: false, comment: '' },
      { questionId: Q2, pointsAwarded: 2, maxPoints: 2, needsReview: false, comment: '' },
      { questionId: Q3, pointsAwarded: 1, maxPoints: 1, needsReview: false, comment: '' },
    ]);
    expect(row.submittedAt).not.toBeNull();
    expect(row.gradedAt).not.toBeNull();

    // Илгээсний дараа: хадгалах/дахин илгээх 409, шинээр эхлэхэд шинэ оролдлого
    expect((await save(u.agent, lessonId, a.id, []).expect(409)).body.code).toBe('QUIZ_ATTEMPT_CLOSED');
    expect((await submit(u.agent, lessonId, a.id).expect(409)).body.code).toBe('QUIZ_ATTEMPT_CLOSED');
    await age();
    const next = (await start(u.agent, lessonId).expect(201)).body;
    expect(next.id).not.toBe(a.id);
    expect(next.answers).toEqual([]);
  });

  it('snapshot нь quiz-ийн дараах засвараас хамаарахгүй', async () => {
    const content = quiz([q1]);
    const { u, lessonId } = await setup(content);
    const a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1B] }]).expect(200);
    await submit(u.agent, lessonId, a.id).expect(201);
    await t.prisma.lesson.update({ where: { id: lessonId }, data: { content: quiz([q1, q2]) as unknown as Prisma.InputJsonValue } });
    expect((await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } })).quizSnapshot).toEqual(content);
  });

  it('тэнцээгүй GRADED оролдлого: дууссангүй, хамгийн өндөр оноо өсөхөөс бусад үед буурахгүй', async () => {
    const { u, lessonId } = await setup(quiz([q1, q2, q3]));
    let a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1B] }]).expect(200); // 2/5 = 40%
    let r = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(r.attempt).toMatchObject({ status: 'GRADED', scorePercent: 40, passed: false });
    expect(r.progress).toMatchObject({ completed: false, bestScorePercent: 40 });

    await age();
    a = (await start(u.agent, lessonId).expect(201)).body;
    r = (await submit(u.agent, lessonId, a.id).expect(201)).body; // хоосон: 0%
    expect(r.progress.bestScorePercent).toBe(40);
    expect(r.quiz.attempts.map((x: { scorePercent: number }) => x.scorePercent)).toEqual([0, 40]);
  });

  it('гараар шалгах асуулттай бол PENDING_REVIEW: явц/дууссан/хамгийн өндөр оноо өөрчлөгдөхгүй', async () => {
    const { u, lessonId } = await setup(quiz([q1, q4], { passPercent: 20 }));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1B] }, { questionId: Q4, text: 'Миний тайлбар' }]).expect(200);

    const res = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(res.attempt).toMatchObject({ status: 'PENDING_REVIEW', earnedPoints: 2, maxPoints: 7, passed: false, gradedAt: null, releasedAt: null });
    expect(res.progress).toMatchObject({ completed: false, bestScorePercent: null });
    expect(res.quiz).toMatchObject({ bestScorePercent: null, passed: false, submittedCount: 1 });
    const row = await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.results).toEqual(expect.arrayContaining([expect.objectContaining({ questionId: Q4, needsReview: true })]));
    expect(await t.prisma.certificate.count()).toBe(0);
  });

  it('PENDING_REVIEW оролдлого өмнөх GRADED оноог бууруулж/өөрчилж чадахгүй', async () => {
    const { u, lessonId } = await setup(quiz([q1, q4], { passPercent: 50 }));
    let a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1B] }]).expect(200); // paragraph хоосон → шалгах шаардлагагүй
    const first = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(first.attempt).toMatchObject({ status: 'GRADED', scorePercent: 28 });

    await age();
    a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1B] }, { questionId: Q4, text: 'тайлбар' }]).expect(200);
    const second = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(second.attempt.status).toBe('PENDING_REVIEW');
    expect(second.progress.bestScorePercent).toBe(28);
  });

  it('releaseMode: manual үед GRADED боловч releasedAt = null; явц GRADED-аас бичигдэнэ', async () => {
    const { u, lessonId } = await setup(quiz([q1], { releaseMode: 'manual', passPercent: 100 }));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1B] }]).expect(200);
    const res = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(res.attempt).toMatchObject({ status: 'GRADED', releasedAt: null, gradedAt: expect.any(String) });
    expect(res.progress).toMatchObject({ completed: true, bestScorePercent: 100 });
  });

  it('заавал бөглөх асуултад хариулаагүй бол 400, оролдлого IN_PROGRESS хэвээр', async () => {
    const { u, lessonId } = await setup(quiz([{ ...q1, required: true }, q3]));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    await save(u.agent, lessonId, a.id, [{ questionId: Q3, text: 'a' }]).expect(200);
    expect((await submit(u.agent, lessonId, a.id).expect(400)).body.code).toBe('QUIZ_REQUIRED_MISSING');
    expect((await t.prisma.quizAttempt.findUniqueOrThrow({ where: { id: a.id } })).status).toBe('IN_PROGRESS');
    await save(u.agent, lessonId, a.id, [{ questionId: Q1, optionIds: [Q1A] }]).expect(200);
    await submit(u.agent, lessonId, a.id).expect(201);
  });

  it('оноогүй quiz (max = 0): "дууссан", хамгийн өндөр оноо бичигдэхгүй (дунджид орохгүй)', async () => {
    const { u, lessonId } = await setup(quiz([{ ...q1, points: 0 }]));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    const res = (await submit(u.agent, lessonId, a.id).expect(201)).body;
    expect(res.attempt).toMatchObject({ status: 'GRADED', maxPoints: 0, earnedPoints: 0, passed: true });
    expect(res.progress).toMatchObject({ completed: true, bestScorePercent: null });
  });
});

describe('maxAttempts', () => {
  it('зөвхөн илгээсэн оролдлого тооцогдоно; хязгаарт хүрсэн бол эхлэх 409', async () => {
    const { u, lessonId } = await setup(quiz([q1], { maxAttempts: 2 }));
    // IN_PROGRESS тооцогдохгүй: эхлээд хаяад дахин эхлэх
    const a1 = (await start(u.agent, lessonId).expect(201)).body;
    expect((await start(u.agent, lessonId).expect(201)).body.id).toBe(a1.id);
    await submit(u.agent, lessonId, a1.id).expect(201);

    await age();
    const a2 = (await start(u.agent, lessonId).expect(201)).body;
    expect((await t.prisma.quizAttempt.count({ where: { status: 'IN_PROGRESS' } }))).toBe(1);
    await submit(u.agent, lessonId, a2.id).expect(201);

    await age();
    const res = await start(u.agent, lessonId).expect(409);
    expect(res.body.code).toBe('QUIZ_MAX_ATTEMPTS');
    const state = (await u.agent.get(`/learning/lessons/${lessonId}`).expect(200)).body.quiz;
    expect(state).toMatchObject({ maxAttempts: 2, submittedCount: 2, inProgress: null });
    expect(await t.prisma.quizAttempt.count()).toBe(2);
  });

  it('багш өөрийн quiz-д хязгааргүй', async () => {
    const { tch, lessonId } = await setup(quiz([q1], { maxAttempts: 1 }));
    for (let i = 0; i < 2; i++) {
      const a = (await start(tch.agent, lessonId).expect(201)).body;
      await submit(tch.agent, lessonId, a.id).expect(201);
    }
  });
});

describe('Хуучин POST quiz-attempts endpoint', () => {
  it('шинэ урсгалаар (эхлэх → хадгалах → илгээх) GRADED оролдлого үүсгэнэ; байгаа IN_PROGRESS-ийг ашиглана', async () => {
    const { u, lessonId } = await setup(quiz([q1, q2, q3]));
    const a = (await start(u.agent, lessonId).expect(201)).body;
    const res = (await u.agent.post(`/learning/lessons/${lessonId}/quiz-attempts`).send({ answers: PERFECT }).expect(201)).body;
    expect(res.attempt).toMatchObject({ id: a.id, status: 'GRADED', scorePercent: 100, passed: true });
    expect(await t.prisma.quizAttempt.count()).toBe(1);
  });
});
