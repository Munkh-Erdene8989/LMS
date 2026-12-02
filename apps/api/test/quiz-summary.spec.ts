import type { LessonType } from '@lms/db';
import type { QuizSummary } from '@lms/shared';
import { grantRoleByIdentifier } from '../src/admin/roles';
import { CREDIT_TX_OPTIONS, CreditsService } from '../src/credits/credits.service';
import { ensureHouseTeacher } from '../src/organizations/house-teacher';
import { createTestApp, loginByEmail, type TestApp } from './harness';

jest.setTimeout(180_000);

let t: TestApp;
let credits: CreditsService;

beforeAll(async () => {
  t = await createTestApp();
  credits = t.app.get(CreditsService);
});
beforeEach(() => t.reset());
afterAll(() => t.close());

type Agent = Awaited<ReturnType<typeof loginByEmail>>['agent'];

// Ticket 56 — quiz v2 хураангуй, сертификатын дүрэм. Оролдлогыг DB-д шууд (ticket 50-ын `status`/`results`/`maxPoints`;
// Prisma төрөл орох хүртэл cast), сертификат/тайлан/хураангуйг HTTP-ээр шалгана.

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SEC = id(900);
const Q_SINGLE = id(1), A = id(11), B = id(12);
const Q_MULTI = id(2), M1 = id(21), M2 = id(22), M3 = id(23);
const Q_SHORT = id(3);
const Q_SCALE = id(4);
const Q_GRID = id(5), R1 = id(51), R2 = id(52), C1 = id(53), C2 = id(54);
const Q_PARA = id(6);

const QUIZ_V2 = {
  version: 2,
  settings: { passPercent: 60, maxAttempts: null, shuffleQuestions: false, shuffleOptions: false, releaseMode: 'immediate', showMissed: true, showCorrect: 'always', showPoints: true },
  sections: [{ id: SEC, title: 'Нэг', description: '', media: null, next: { kind: 'submit' } }],
  questions: [
    { id: Q_SINGLE, sectionId: SEC, type: 'single', text: 'Нэг', description: '', required: true, points: 1, media: null, feedback: { correct: '', incorrect: '' }, options: [{ id: A, text: 'А', media: null, goToSectionId: null }, { id: B, text: 'Б', media: null, goToSectionId: null }], correctOptionIds: [A] },
    { id: Q_MULTI, sectionId: SEC, type: 'multiple', text: 'Олон', description: '', required: false, points: 1, media: null, feedback: { correct: '', incorrect: '' }, options: [{ id: M1, text: '1', media: null }, { id: M2, text: '2', media: null }, { id: M3, text: '3', media: null }], correctOptionIds: [M1, M2] },
    { id: Q_SHORT, sectionId: SEC, type: 'short', text: 'Богино', description: '', required: false, points: 1, media: null, feedback: { correct: '', incorrect: '' }, acceptedAnswers: ['улаанбаатар'], numericTolerance: null, gradingMode: 'auto' },
    { id: Q_SCALE, sectionId: SEC, type: 'scale', text: 'Үнэлгээ', description: '', required: false, points: 0, media: null, feedback: { correct: '', incorrect: '' }, min: 1, max: 5, minLabel: '', maxLabel: '', correctValue: null },
    { id: Q_GRID, sectionId: SEC, type: 'gridSingle', text: 'Мөр багана', description: '', required: false, points: 1, media: null, feedback: { correct: '', incorrect: '' }, rows: [{ id: R1, text: 'М1' }, { id: R2, text: 'М2' }], columns: [{ id: C1, text: 'Б1' }, { id: C2, text: 'Б2' }], correct: { [R1]: [C1], [R2]: [C2] } },
    { id: Q_PARA, sectionId: SEC, type: 'paragraph', text: 'Урт', description: '', required: false, points: 5, media: null, feedback: { correct: '', incorrect: '' }, maxLength: 1000 },
  ],
};

interface Res {
  questionId: string;
  pointsAwarded: number;
  maxPoints: number;
  needsReview: boolean;
  comment: string;
}
const res = (questionId: string, pointsAwarded: number, maxPoints: number, needsReview = false): Res => ({ questionId, pointsAwarded, maxPoints, needsReview, comment: '' });

type AttemptOpts = { score: number; status?: 'GRADED' | 'PENDING_REVIEW' | 'IN_PROGRESS'; maxPoints?: number; answers?: unknown[]; results?: Res[] };
const attempt = (userId: string, courseId: string, lessonId: string, o: AttemptOpts) =>
  (t.prisma.quizAttempt as unknown as { create(a: unknown): Promise<unknown> }).create({
    data: {
      userId,
      courseId,
      lessonId,
      answers: o.answers ?? [],
      correctCount: 0,
      questionCount: 1,
      scorePercent: o.score,
      passPercent: 60,
      passed: o.score >= 60,
      status: o.status ?? 'GRADED',
      maxPoints: o.maxPoints ?? 10,
      earnedPoints: 0,
      results: o.results ?? undefined,
      gradedAt: (o.status ?? 'GRADED') === 'GRADED' ? new Date() : null,
      submittedAt: o.status === 'IN_PROGRESS' ? null : new Date(),
    },
  });

async function user(email: string, roles: ('TEACHER' | 'ADMIN')[] = [], name = 'Нэр Овог') {
  const s = await loginByEmail(t, email);
  for (const r of roles) await grantRoleByIdentifier(t.prisma, email, r);
  await s.agent.patch('/me').send({ name }).expect(200);
  return s;
}

let seq = 0;
async function course(teacherId: string, types: LessonType[], opts: { private?: boolean; quiz?: unknown } = {}) {
  const row = await t.prisma.course.create({
    data: {
      teacherId,
      title: `Курс ${++seq}`,
      priceCredits: opts.private ? 0 : 10,
      visibility: opts.private ? 'PRIVATE' : 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      sections: { create: { title: 'Бүлэг', position: 0 } },
    },
    include: { sections: true },
  });
  const lessons: { id: string; type: LessonType }[] = [];
  for (const [i, type] of types.entries()) {
    const content = type === 'QUIZ' ? (opts.quiz ?? QUIZ_V2) : type === 'TEXT' ? { markdown: 'x' } : {};
    const l = await t.prisma.lesson.create({
      data: { courseId: row.id, sectionId: row.sections[0]!.id, title: `Хичээл ${i}`, type, position: i, priceCredits: 5, reviewStatus: 'APPROVED', content: content as object },
    });
    lessons.push({ id: l.id, type });
  }
  return { id: row.id, lessons };
}

const summary = async (a: Agent, lessonId: string, expected = 200) => (await a.get(`/teacher/lessons/${lessonId}/quiz/summary`).expect(expected)).body as QuizSummary;

describe('Багшийн хариултын хураангуй (story 98)', () => {
  it('илгээсэн тоо, дундаж/медиан, асуулт бүрийн тархалт, зөв хувь, pending', async () => {
    const tch = await user('t@example.mn', ['TEACHER']);
    const c = await course(tch.user.id, ['QUIZ']);
    const lesson = c.lessons[0]!.id;
    const ids = await Promise.all(['a', 'b', 'c', 'd', 'e'].map(async (n) => (await user(`${n}@example.mn`)).user.id));

    await attempt(ids[0]!, c.id, lesson, {
      score: 80,
      answers: [
        { questionId: Q_SINGLE, optionIds: [A] },
        { questionId: Q_MULTI, optionIds: [M1, M2] },
        { questionId: Q_SHORT, text: '  Улаанбаатар ' },
        { questionId: Q_SCALE, value: 4 },
        { questionId: Q_GRID, grid: { [R1]: [C1], [R2]: [C2] } },
      ],
      results: [res(Q_SINGLE, 1, 1), res(Q_MULTI, 1, 1), res(Q_SHORT, 1, 1), res(Q_SCALE, 0, 0), res(Q_GRID, 2, 2), res(Q_PARA, 0, 5, true)],
    });
    await attempt(ids[1]!, c.id, lesson, {
      score: 40,
      answers: [
        { questionId: Q_SINGLE, optionIds: [B] },
        { questionId: Q_MULTI, optionIds: [M1, M3] },
        { questionId: Q_SHORT, text: 'улаанбаатар' },
        { questionId: Q_SCALE, value: 4 },
        { questionId: Q_GRID, grid: { [R1]: [C2], [R2]: [C2] } },
      ],
      results: [res(Q_SINGLE, 0, 1), res(Q_MULTI, 0, 1), res(Q_SHORT, 1, 1), res(Q_SCALE, 0, 0), res(Q_GRID, 1, 2)],
    });
    await attempt(ids[2]!, c.id, lesson, {
      score: 100,
      answers: [{ questionId: Q_SINGLE, optionIds: [A] }, { questionId: Q_SHORT, text: 'Дархан' }, { questionId: Q_SCALE, value: 5 }],
      results: [res(Q_SINGLE, 1, 1), res(Q_SHORT, 0, 1)],
    });
    // pending: илгээсэн боловч шалгагдаагүй — оноонд орохгүй
    await attempt(ids[3]!, c.id, lesson, { score: 10, status: 'PENDING_REVIEW', answers: [{ questionId: Q_SINGLE, optionIds: [B] }], results: [res(Q_SINGLE, 0, 1), res(Q_PARA, 0, 5, true)] });
    // дуусаагүй — тооцогдохгүй
    await attempt(ids[4]!, c.id, lesson, { score: 0, status: 'IN_PROGRESS', answers: [{ questionId: Q_SINGLE, optionIds: [A] }] });

    const s = await summary(tch.agent, lesson);
    expect(s).toMatchObject({ submittedCount: 4, gradedCount: 3, pendingCount: 1, averagePercent: 73.3, medianPercent: 80 });
    const q = (qid: string) => s.questions.find((x) => x.questionId === qid)!;

    expect(q(Q_SINGLE).options!.map((o) => [o.id, o.count, o.correct])).toEqual([[A, 2, true], [B, 2, false]]);
    expect(q(Q_SINGLE)).toMatchObject({ responseCount: 4, correctPercent: 50 }); // 2 зөв / 4 шалгагдсан
    expect(q(Q_MULTI).options!.map((o) => o.count)).toEqual([2, 1, 1]);
    expect(q(Q_SHORT).topAnswers).toEqual([{ text: 'Улаанбаатар', count: 2 }, { text: 'Дархан', count: 1 }]);
    expect(q(Q_SCALE).scale).toEqual([1, 2, 3, 4, 5].map((value) => ({ value, count: value === 4 ? 2 : value === 5 ? 1 : 0 })));
    expect(q(Q_SCALE).correctPercent).toBeNull();
    expect(q(Q_GRID).grid![0]!.columns.map((c) => c.count)).toEqual([1, 1]); // М1: Б1 1, Б2 1
    expect(q(Q_GRID).grid![1]!.columns.map((c) => c.count)).toEqual([0, 2]);
    expect(q(Q_PARA)).toMatchObject({ responseCount: 0, pendingCount: 2, correctPercent: null });
    expect(s.questions.map((x) => x.questionId)).toEqual([Q_SINGLE, Q_MULTI, Q_SHORT, Q_SCALE, Q_GRID, Q_PARA]);
  });

  it('богино хариултын топ 20 хязгаартай', async () => {
    const tch = await user('t@example.mn', ['TEACHER']);
    const c = await course(tch.user.id, ['QUIZ']);
    const lesson = c.lessons[0]!.id;
    const u = (await user('l@example.mn')).user.id;
    for (let i = 0; i < 25; i++) await attempt(u, c.id, lesson, { score: 50, answers: [{ questionId: Q_SHORT, text: `хариу ${String(i).padStart(2, '0')}` }] });
    const s = await summary(tch.agent, lesson);
    expect(s.questions.find((x) => x.questionId === Q_SHORT)!.topAnswers).toHaveLength(20);
  });

  it('хоосон quiz: тоо 0, дундаж null', async () => {
    const tch = await user('t@example.mn', ['TEACHER']);
    const c = await course(tch.user.id, ['QUIZ']);
    expect(await summary(tch.agent, c.lessons[0]!.id)).toMatchObject({ submittedCount: 0, averagePercent: null, medianPercent: null });
  });

  it('хуучин (v1) quiz-д ажиллана', async () => {
    const tch = await user('t@example.mn', ['TEACHER']);
    const v1 = { passPercent: 60, questions: [{ id: Q_SINGLE, text: 'Нэг', multiple: false, options: [{ id: A, text: 'А' }, { id: B, text: 'Б' }], correctOptionIds: [A] }] };
    const c = await course(tch.user.id, ['QUIZ'], { quiz: v1 });
    const u = (await user('l@example.mn')).user.id;
    await attempt(u, c.id, c.lessons[0]!.id, { score: 100, answers: [{ questionId: Q_SINGLE, optionIds: [A] }] });
    const s = await summary(tch.agent, c.lessons[0]!.id);
    expect(s.questions[0]).toMatchObject({ type: 'single', responseCount: 1, correctPercent: 100 });
  });

  it('эрх: эзэн багш ба админ; бусад багш, суралцагч, нэвтрээгүй, quiz биш хичээл', async () => {
    const owner = await user('t@example.mn', ['TEACHER']);
    const other = await user('t2@example.mn', ['TEACHER']);
    const admin = await user('admin@example.mn', ['ADMIN']);
    const learner = await user('l@example.mn');
    const c = await course(owner.user.id, ['QUIZ', 'TEXT']);
    await summary(owner.agent, c.lessons[0]!.id);
    await summary(admin.agent, c.lessons[0]!.id);
    await summary(other.agent, c.lessons[0]!.id, 403);
    await summary(learner.agent, c.lessons[0]!.id, 403);
    await t.http().get(`/teacher/lessons/${c.lessons[0]!.id}/quiz/summary`).expect(401);
    expect((await owner.agent.get(`/teacher/lessons/${c.lessons[1]!.id}/quiz/summary`).expect(400)).body.code).toBe('NOT_A_QUIZ');
    await owner.agent.get(`/teacher/lessons/${id(777)}/quiz/summary`).expect(404);
  });

  it('private курс: house teacher (эзэн) ба админ', async () => {
    const house = await ensureHouseTeacher(t.prisma, { identifier: 'house@example.mn' });
    const houseSession = await loginByEmail(t, 'house@example.mn');
    expect(houseSession.user.id).toBe(house.userId);
    const stranger = await user('t2@example.mn', ['TEACHER']);
    const admin = await user('admin@example.mn', ['ADMIN']);
    const c = await course(house.userId, ['QUIZ'], { private: true });
    await summary(houseSession.agent, c.lessons[0]!.id);
    await summary(admin.agent, c.lessons[0]!.id);
    await summary(stranger.agent, c.lessons[0]!.id, 403);
  });
});

describe('Сертификат — quiz v2 дүрэм', () => {
  const buyCourse = (a: Agent, courseId: string, expected: number) =>
    a.post(`/purchases/courses/${courseId}`).send({ confirmNoRefund: true, expectedCredits: expected }).expect(201);
  const status = async (a: Agent, courseId: string) => (await a.get(`/learning/courses/${courseId}/certificate`).expect(200)).body;

  async function setup(types: LessonType[]) {
    const tch = await user('t@example.mn', ['TEACHER']);
    const c = await course(tch.user.id, types);
    const l = await user('l@example.mn');
    await t.prisma.$transaction((tx) => credits.grant(tx, { userId: l.user.id, credits: 100, source: 'ADMIN_ADJUST' }), CREDIT_TX_OPTIONS);
    await buyCourse(l.agent, c.id, 10);
    const complete = (lessonId: string) =>
      t.prisma.lessonProgress.upsert({
        where: { userId_lessonId: { userId: l.user.id, lessonId } },
        create: { userId: l.user.id, lessonId, courseId: c.id, completedAt: new Date() },
        update: { completedAt: new Date() },
      });
    return { c, l, complete };
  }

  it('дундаж = quiz бүрийн хамгийн өндөр GRADED оноо; PENDING оноо тооцогдохгүй', async () => {
    const { c, l, complete } = await setup(['QUIZ', 'QUIZ']);
    const [q1, q2] = c.lessons.map((x) => x.id) as [string, string];
    await complete(q1);
    await complete(q2);
    await attempt(l.user.id, c.id, q1, { score: 60 });
    await attempt(l.user.id, c.id, q1, { score: 90 });
    await attempt(l.user.id, c.id, q1, { score: 100, status: 'PENDING_REVIEW' });
    await attempt(l.user.id, c.id, q2, { score: 61 });
    const s = await status(l.agent, c.id);
    expect(s.eligibility).toMatchObject({ quizAveragePercent: 75, pendingQuizCount: 0, eligible: true }); // floor((90 + 61) / 2)
    expect((await l.agent.post(`/learning/courses/${c.id}/certificate`).expect(201)).body.quizAveragePercent).toBe(75);
  });

  it('GRADED-гүй, гэхдээ pending quiz байвал сертификат хүлээгдэнэ; шалгагдмагц олгогдоно', async () => {
    const { c, l, complete } = await setup(['QUIZ', 'QUIZ']);
    const [q1, q2] = c.lessons.map((x) => x.id) as [string, string];
    await complete(q1);
    await complete(q2);
    await attempt(l.user.id, c.id, q1, { score: 100 });
    await attempt(l.user.id, c.id, q2, { score: 0, status: 'PENDING_REVIEW' });

    const waiting = await status(l.agent, c.id);
    expect(waiting.eligibility).toMatchObject({ quizAveragePercent: 100, pendingQuizCount: 1, eligible: false });
    expect((await l.agent.post(`/learning/courses/${c.id}/certificate`).expect(409)).body.code).toBe('CERTIFICATE_NOT_ELIGIBLE');
    expect(await t.prisma.certificate.count()).toBe(0);

    // Багш шалгаж GRADED болгоно
    await t.prisma.$executeRaw`UPDATE quiz_attempts SET status = 'GRADED', score_percent = 80, graded_at = now() WHERE lesson_id = ${q2}::uuid`;
    const after = await status(l.agent, c.id);
    expect(after.eligibility).toMatchObject({ quizAveragePercent: 90, pendingQuizCount: 0, eligible: true });
    await l.agent.post(`/learning/courses/${c.id}/certificate`).expect(201);
  });

  it('pending байсан ч өөр оролдлого GRADED байвал тэр quiz хүлээгдэхгүй', async () => {
    const { c, l, complete } = await setup(['QUIZ']);
    const q = c.lessons[0]!.id;
    await complete(q);
    await attempt(l.user.id, c.id, q, { score: 70 });
    await attempt(l.user.id, c.id, q, { score: 0, status: 'PENDING_REVIEW' });
    expect((await status(l.agent, c.id)).eligibility).toMatchObject({ quizAveragePercent: 70, pendingQuizCount: 0, eligible: true });
  });

  it('max = 0 quiz дунджид орохгүй; бүх quiz max = 0 бол дундаж шаардахгүй', async () => {
    const { c, l, complete } = await setup(['QUIZ', 'QUIZ']);
    const [q1, q2] = c.lessons.map((x) => x.id) as [string, string];
    await complete(q1);
    await complete(q2);
    await attempt(l.user.id, c.id, q1, { score: 80 });
    await attempt(l.user.id, c.id, q2, { score: 0, maxPoints: 0 });
    // 0% нь дунджийг 40 болгох байсан — max = 0 орохгүй тул 80
    expect((await status(l.agent, c.id)).eligibility).toMatchObject({ quizAveragePercent: 80, eligible: true });
    await t.prisma.$executeRaw`UPDATE quiz_attempts SET max_points = 0, score_percent = 0 WHERE lesson_id = ${q1}::uuid`;
    expect((await status(l.agent, c.id)).eligibility).toMatchObject({ quizAveragePercent: null, eligible: true });
  });
});
