import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Prisma } from '@lms/db';
import { quizV2Schema, type QuizQuestion, type StoredQuizV2 } from '@lms/shared';
import { grantRoleByIdentifier } from '../src/admin/roles';
import { scoreQuizV2 } from '@lms/shared';
import { createTestApp, loginByEmail, type TestApp } from './harness';

jest.setTimeout(180_000);

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

const MIGRATION_SQL = readFileSync(
  resolve(__dirname, '../../../packages/db/prisma/migrations/20261201490000_quiz_v2/migration.sql'),
  'utf8',
);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const Q1 = id(1), Q1A = id(11), Q1B = id(12);
const Q2 = id(2), Q2A = id(21), Q2B = id(22), Q2C = id(23);

const LEGACY = {
  passPercent: 60,
  questions: [
    { id: Q1, text: '2 + 2 = ?', multiple: false, options: [{ id: Q1A, text: '3' }, { id: Q1B, text: '4' }], correctOptionIds: [Q1B] },
    {
      id: Q2,
      text: 'Тэгш тоо',
      multiple: true,
      options: [{ id: Q2A, text: '2' }, { id: Q2B, text: '3' }, { id: Q2C, text: '4' }],
      correctOptionIds: [Q2A, Q2C],
    },
  ],
};

async function makeCourse(contents: { type: 'QUIZ' | 'TEXT'; content: Prisma.InputJsonValue; preview?: boolean; draft?: boolean }[]) {
  const s = await loginByEmail(t, 'teacher@example.mn');
  await grantRoleByIdentifier(t.prisma, 'teacher@example.mn', 'TEACHER');
  const course = await t.prisma.course.create({
    data: {
      teacherId: s.user.id,
      title: 'Курс',
      priceCredits: 10,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      sections: { create: { title: '1', position: 0 } },
    },
    include: { sections: true },
  });
  const ids: string[] = [];
  for (const [i, l] of contents.entries()) {
    const lesson = await t.prisma.lesson.create({
      data: {
        courseId: course.id,
        sectionId: course.sections[0]!.id,
        title: `Хичээл ${i + 1}`,
        type: l.type,
        position: i,
        isFreePreview: l.preview ?? false,
        reviewStatus: l.draft ? 'DRAFT' : 'APPROVED',
        content: l.content,
      },
    });
    ids.push(lesson.id);
  }
  return { teacher: s, courseId: course.id, ids };
}

type ChoiceQ = Extract<QuizQuestion, { type: 'single' | 'dropdown' | 'multiple' }>;

describe('Data migration: хуучин quiz → v2', () => {
  it('нэг section, single/multiple, points 1; id, зөв хариу, passPercent хадгалагдана; v2 schema-д таарна', async () => {
    const text = { markdown: 'өөрчлөгдөхгүй' };
    const c = await makeCourse([
      { type: 'QUIZ', content: LEGACY },
      { type: 'TEXT', content: text },
      { type: 'QUIZ', content: {} },
    ]);
    await t.prisma.$executeRawUnsafe(MIGRATION_SQL);

    const rows = await t.prisma.lesson.findMany({ where: { courseId: c.courseId }, orderBy: { position: 'asc' } });
    const quiz = quizV2Schema.parse(rows[0]!.content);
    expect(quiz.settings).toEqual({
      passPercent: 60,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      releaseMode: 'immediate',
      showMissed: false,
      showCorrect: 'never',
      showPoints: false,
    });
    expect(quiz.sections).toHaveLength(1);
    expect(quiz.sections[0]).toMatchObject({ title: '', description: '', media: null, next: { kind: 'submit' } });
    expect(quiz.questions.map((q) => [q.id, q.type, q.points, q.sectionId === quiz.sections[0]!.id, q.required])).toEqual([
      [Q1, 'single', 1, true, false],
      [Q2, 'multiple', 1, true, false],
    ]);
    const [q1, q2] = quiz.questions as [ChoiceQ, ChoiceQ];
    expect(q1.options).toEqual([
      { id: Q1A, text: '3', media: null, goToSectionId: null },
      { id: Q1B, text: '4', media: null, goToSectionId: null },
    ]);
    expect(q1.correctOptionIds).toEqual([Q1B]);
    expect(q2.options.map((o) => o.id)).toEqual([Q2A, Q2B, Q2C]);
    expect(q2.correctOptionIds).toEqual([Q2A, Q2C]);
    expect(q1.feedback).toEqual({ correct: '', incorrect: '' });

    // Хөрвөсөн quiz хуучин оноотой ижил оноолно: Q1 зөв, Q2 буруу → 50%
    const score = scoreQuizV2(quiz, [
      { questionId: Q1, optionIds: [Q1B] },
      { questionId: Q2, optionIds: [Q2A] },
    ]);
    expect([score.earnedPoints, score.maxPoints, score.scorePercent]).toEqual([1, 2, 50]);

    // TEXT хөндөгдөөгүй; хоосон quiz `{}` → асуултгүй v2, passPercent 70
    expect(rows[1]!.content).toEqual(text);
    const empty = quizV2Schema.parse(rows[2]!.content);
    expect([empty.questions.length, empty.sections.length, empty.settings.passPercent]).toEqual([0, 1, 70]);
  });

  it('idempotent: дахин ажиллуулахад v2 мөр өөрчлөгдөхгүй (section id ч хэвээр)', async () => {
    const c = await makeCourse([{ type: 'QUIZ', content: LEGACY }]);
    await t.prisma.$executeRawUnsafe(MIGRATION_SQL);
    const first = (await t.prisma.lesson.findUniqueOrThrow({ where: { id: c.ids[0]! } })).content;
    await t.prisma.$executeRawUnsafe(MIGRATION_SQL);
    expect((await t.prisma.lesson.findUniqueOrThrow({ where: { id: c.ids[0]! } })).content).toEqual(first);
  });
});

describe('Quiz v2 — багшийн API ба learner view', () => {
  const S = id(100);
  const base = (qid: string) => ({
    id: qid,
    sectionId: S,
    text: `Асуулт ${qid}`,
    description: '',
    required: false,
    points: 2,
    media: null,
    feedback: { correct: 'ЗӨВ-ТАЙЛБАР', incorrect: 'БУРУУ-ТАЙЛБАР' },
  });
  const V2 = {
    version: 2,
    settings: {
      passPercent: 50,
      maxAttempts: 3,
      shuffleQuestions: true,
      shuffleOptions: false,
      releaseMode: 'manual',
      showMissed: true,
      showCorrect: 'afterPass',
      showPoints: true,
    },
    sections: [{ id: S, title: 'Нэгдүгээр хэсэг', description: '', media: { kind: 'youtube', videoId: 'dQw4w9WgXcQ' }, next: { kind: 'submit' } }],
    questions: [
      {
        ...base(id(1)),
        type: 'single',
        options: [
          { id: id(11), text: 'a', media: null, goToSectionId: null },
          { id: id(12), text: 'b', media: null, goToSectionId: 'submit' },
        ],
        correctOptionIds: [id(12)],
      },
      { ...base(id(2)), type: 'short', acceptedAnswers: ['СЕКРЕТ-ХАРИУ'], numericTolerance: 0.5, gradingMode: 'hybrid' },
      { ...base(id(3)), type: 'scale', min: 1, max: 5, minLabel: 'бага', maxLabel: 'их', correctValue: 4 },
      {
        ...base(id(4)),
        type: 'gridMultiple',
        rows: [{ id: id(41), text: 'м' }],
        columns: [{ id: id(42), text: 'а' }, { id: id(43), text: 'б' }],
        correct: { [id(41)]: [id(43)] },
      },
      { ...base(id(5)), type: 'date', includeYear: true, correctValue: '2024-02-29' },
      { ...base(id(6)), type: 'time', correctValue: '09:30' },
      { ...base(id(7)), type: 'paragraph', maxLength: 500 },
      { ...base(id(8)), type: 'file', maxFiles: 2, allowedMime: ['application/pdf'], maxBytes: 10 * 1024 * 1024 },
    ],
  };

  it('v2 контент хадгалагдана; багшид бүтнээр, learner-т зөв хариу, feedback-гүй', async () => {
    const c = await makeCourse([
      { type: 'QUIZ', content: { passPercent: 70, questions: [] }, draft: true },
      { type: 'QUIZ', content: {}, preview: true },
    ]);
    const patch = (content: unknown) => c.teacher.agent.patch(`/teacher/lessons/${c.ids[0]}`).send({ content });

    const view = (await patch(V2).expect(200)).body.sections[0].lessons[0];
    expect(view.content).toMatchObject({ type: 'QUIZ', revealed: true });
    expect(view.content.quiz.questions.map((q: { type: string }) => q.type)).toEqual([
      'single', 'short', 'scale', 'gridMultiple', 'date', 'time', 'paragraph', 'file',
    ]);
    expect(view.content.quiz.questions[1]).toMatchObject({ acceptedAnswers: ['СЕКРЕТ-ХАРИУ'], gradingMode: 'hybrid' });
    expect(view.problems).toEqual([]);

    // Хадгалсан хэлбэрийг learner-ийн preview lesson-д хуулж learner view шалгана
    const stored = (await t.prisma.lesson.findUniqueOrThrow({ where: { id: c.ids[0]! } })).content as unknown as StoredQuizV2;
    expect(quizV2Schema.safeParse(stored).success).toBe(true);
    await t.prisma.lesson.update({ where: { id: c.ids[1]! }, data: { content: stored as unknown as Prisma.InputJsonValue } });
    const u = await loginByEmail(t, 'learner@example.mn');
    const lesson = (await u.agent.get(`/catalog/lessons/${c.ids[1]}`).expect(200)).body;
    expect(lesson.content).toMatchObject({ type: 'QUIZ', revealed: false });
    const json = JSON.stringify(lesson);
    for (const secret of [
      'correctOptionIds', 'СЕКРЕТ-ХАРИУ', 'acceptedAnswers', 'numericTolerance', 'correctValue',
      'ЗӨВ-ТАЙЛБАР', 'БУРУУ-ТАЙЛБАР', 'feedback', '"correct"', '2024-02-29',
    ]) {
      expect(json).not.toContain(secret);
    }
    expect(json).toContain('Нэгдүгээр хэсэг');
    const single = lesson.content.quiz.questions.find((q: { type: string }) => q.type === 'single');
    expect(single.options[1].goToSectionId).toBe('submit');
  });

  it('дутуу ноорог хадгалагдана, зөв хариугүй автомат асуулт problems-д; буруу бүтэц 400', async () => {
    const c = await makeCourse([{ type: 'QUIZ', content: { passPercent: 70, questions: [] }, draft: true }]);
    const patch = (content: unknown) => c.teacher.agent.patch(`/teacher/lessons/${c.ids[0]}`).send({ content });
    const draft = {
      ...V2,
      questions: [
        { ...base(id(3)), type: 'scale', min: 1, max: 5, minLabel: '', maxLabel: '', correctValue: null },
        { ...base(id(2)), type: 'short', acceptedAnswers: [], numericTolerance: null, gradingMode: 'auto' },
      ],
    };
    const view = (await patch(draft).expect(200)).body.sections[0].lessons[0];
    expect(view.problems).toEqual([
      '1-р асуулт (шугаман хэмжүүр): оноотой боловч зөв утга тохируулаагүй',
      '2-р асуулт (богино хариулт): зөв хариулт оруулаагүй (эсвэл гараар шалгахаар тохируулна уу)',
    ]);

    expect((await patch({ ...V2, questions: [{ ...V2.questions[0], sectionId: 'алга' }] }).expect(400)).body.code).toBe('CONTENT_TYPE_MISMATCH');
    expect((await patch({ ...V2, sections: [] }).expect(400)).body.code).toBe('CONTENT_TYPE_MISMATCH');
    expect((await patch({ ...V2, questions: [{ ...V2.questions[0], points: 500 }] }).expect(400)).body.code).toBe('CONTENT_TYPE_MISMATCH');
  });
});
