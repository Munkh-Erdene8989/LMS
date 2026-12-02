import { quizV2Schema, toQuizViewV2, type QuizAnswerV2, type QuizQuestion, type StoredQuizV2 } from '@lms/shared';
import { QuizInputV2, quizProblems } from '../src/catalog/quiz-v2';
import { scoreQuizV2, shortAnswerMatches } from '@lms/shared';
import { answersMatchQuiz, unansweredRequired } from '../src/learning/quiz';

// Хүснэгтийн тест биш, цэвэр unit: оноолох engine, schema, learner view, problems.

type SingleQ = Extract<QuizQuestion, { type: 'single' | 'dropdown' }>;

const S1 = 's1';
const S2 = 's2';

const base = (id: string, over: Partial<QuizQuestion> = {}) => ({
  id,
  sectionId: S1,
  text: `Асуулт ${id}`,
  description: '',
  required: false,
  points: 2,
  media: null,
  feedback: { correct: 'зөв', incorrect: 'буруу' },
  ...over,
});

function quiz(questions: QuizQuestion[], sections = [S1]): StoredQuizV2 {
  return {
    version: 2,
    settings: {
      passPercent: 70,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      releaseMode: 'immediate',
      showMissed: false,
      showCorrect: 'never',
      showPoints: false,
    },
    sections: sections.map((id) => ({ id, title: id, description: '', media: null, next: { kind: 'next' } })),
    questions,
  };
}

const opt = (id: string) => ({ id, text: id, media: null });
const single = (id: string, correct: string[], over = {}): QuizQuestion => ({
  ...base(id),
  type: 'single',
  options: ['a', 'b', 'c'].map((k) => ({ ...opt(`${id}${k}`), goToSectionId: null })),
  correctOptionIds: correct.map((k) => `${id}${k}`),
  ...over,
});
const multiple = (id: string, correct: string[]): QuizQuestion => ({
  ...base(id),
  type: 'multiple',
  options: ['a', 'b', 'c'].map((k) => opt(`${id}${k}`)),
  correctOptionIds: correct.map((k) => `${id}${k}`),
});
const short = (id: string, over: Partial<Extract<QuizQuestion, { type: 'short' }>> = {}): QuizQuestion => ({
  ...base(id),
  type: 'short',
  acceptedAnswers: ['Улаанбаатар', 'UB'],
  numericTolerance: null,
  gradingMode: 'auto',
  ...over,
});
const scale = (id: string, correctValue: number | null): QuizQuestion => ({
  ...base(id),
  type: 'scale',
  min: 1,
  max: 5,
  minLabel: '',
  maxLabel: '',
  correctValue,
});
const grid = (id: string, type: 'gridSingle' | 'gridMultiple', correct: Record<string, string[]>): QuizQuestion => ({
  ...base(id),
  type,
  rows: [
    { id: 'r1', text: 'Мөр 1' },
    { id: 'r2', text: 'Мөр 2' },
  ],
  columns: [
    { id: 'c1', text: 'Багана 1' },
    { id: 'c2', text: 'Багана 2' },
    { id: 'c3', text: 'Багана 3' },
  ],
  correct,
});

const ans = (questionId: string, rest: Omit<QuizAnswerV2, 'questionId'> = {}): QuizAnswerV2 => ({ questionId, ...rest });

describe('scoreQuizV2 — сонголттой асуулт', () => {
  it('single/dropdown: зөв сонголт points авна, буруу/хоосон 0', () => {
    const q = quiz([single('q1', ['b']), { ...single('q2', ['a']), type: 'dropdown' } as QuizQuestion]);
    const r = scoreQuizV2(q, [ans('q1', { optionIds: ['q1b'] }), ans('q2', { optionIds: ['q2c'] })]);
    expect(r.results.map((x) => [x.pointsAwarded, x.maxPoints, x.needsReview])).toEqual([
      [2, 2, false],
      [0, 2, false],
    ]);
    expect([r.earnedPoints, r.maxPoints, r.scorePercent, r.needsReview]).toEqual([2, 4, 50, false]);
    expect(scoreQuizV2(q, []).earnedPoints).toBe(0);
  });

  it('multiple: яг таг таарвал л оноо (хэсэгчилсэн, илүү сонголт 0)', () => {
    const q = quiz([multiple('m', ['a', 'c'])]);
    const score = (optionIds: string[]) => scoreQuizV2(q, [ans('m', { optionIds: optionIds.map((k) => `m${k}`) })]).earnedPoints;
    expect(score(['a', 'c'])).toBe(2);
    expect(score(['c', 'a'])).toBe(2);
    expect(score(['a'])).toBe(0);
    expect(score(['a', 'b', 'c'])).toBe(0);
    expect(score([])).toBe(0);
  });

  it('зөв хариу тохируулаагүй асуулт max-д орохгүй (0 оноотой асуулттай адил)', () => {
    const r = scoreQuizV2(quiz([single('q1', []), single('q2', ['a'])]), []);
    expect([r.maxPoints, r.results[0]!.maxPoints]).toEqual([2, 0]);
  });

  it('буруу хариулт → INVALID_ANSWERS (байхгүй асуулт, давхардал, байхгүй сонголт, single-д олон)', () => {
    const q = quiz([single('q1', ['a']), multiple('m', ['a'])]);
    const bad = (answers: QuizAnswerV2[]) => expect(answersMatchQuiz(q, answers)).toBe(false);
    bad([ans('nope')]);
    bad([ans('q1'), ans('q1')]);
    bad([ans('q1', { optionIds: ['x'] })]);
    bad([ans('q1', { optionIds: ['q1a', 'q1b'] })]);
    bad([ans('m', { optionIds: ['ma', 'ma'] })]);
  });
});

describe('scoreQuizV2 — богино хариулт', () => {
  it('trim, давхар зай, том жижиг үсэг ялгахгүй', () => {
    const q = quiz([short('s', { acceptedAnswers: ['Улаан Баатар'] })]);
    const score = (text: string) => scoreQuizV2(q, [ans('s', { text })]).earnedPoints;
    expect(score('  улаан   БААТАР ')).toBe(2);
    expect(score('улаанбаатар')).toBe(0);
    expect(score('')).toBe(0);
  });

  it('numericTolerance: |x − a| ≤ tol; таслал, текстэн хариулт', () => {
    expect(shortAnswerMatches('3.14', ['3.1416'], 0.01)).toBe(true);
    expect(shortAnswerMatches('3,15', ['3.1416'], 0.01)).toBe(true);
    expect(shortAnswerMatches('3.2', ['3.1416'], 0.01)).toBe(false);
    expect(shortAnswerMatches('3.2', ['3.1416'], null)).toBe(false);
    expect(shortAnswerMatches('0.3', ['0.1'], 0.2)).toBe(true); // хөвөгч таслалын алдаанд тэсвэртэй
    expect(shortAnswerMatches('арав', ['10'], 1)).toBe(false);
    expect(shortAnswerMatches('арав', ['арав', '10'], 1)).toBe(true);
  });

  it('auto: таарахгүй бол 0, needsReview үгүй; зөв хариугүй auto max-д орохгүй', () => {
    const r = scoreQuizV2(quiz([short('s'), short('t', { acceptedAnswers: [] })]), [ans('s', { text: 'Дархан' }), ans('t', { text: 'x' })]);
    expect(r.results.map((x) => [x.pointsAwarded, x.maxPoints, x.needsReview])).toEqual([
      [0, 2, false],
      [0, 0, false],
    ]);
  });

  it('hybrid: таарвал зөв, таарахгүй бол гараар шалгана; хоосон бол шалгах зүйлгүй', () => {
    const q = quiz([short('s', { gradingMode: 'hybrid' })]);
    expect(scoreQuizV2(q, [ans('s', { text: 'ub' })]).results[0]).toMatchObject({ pointsAwarded: 2, needsReview: false });
    const miss = scoreQuizV2(q, [ans('s', { text: 'Эрдэнэт' })]);
    expect(miss.results[0]).toMatchObject({ pointsAwarded: 0, maxPoints: 2, needsReview: true });
    expect(miss.needsReview).toBe(true);
    expect(scoreQuizV2(q, []).needsReview).toBe(false);
  });

  it('manual: таарсан ч үргэлж гараар шалгана', () => {
    const r = scoreQuizV2(quiz([short('s', { gradingMode: 'manual' })]), [ans('s', { text: 'UB' })]);
    expect(r.results[0]).toMatchObject({ pointsAwarded: 0, maxPoints: 2, needsReview: true });
  });
});

describe('scoreQuizV2 — урт хариулт, файл', () => {
  const q = quiz([
    { ...base('p'), type: 'paragraph', maxLength: 50 },
    { ...base('f'), type: 'file', maxFiles: 2, allowedMime: [], maxBytes: 1000 },
  ]);

  it('үргэлж гараар: хариулсан бол needsReview, оноо 0, max-д points орно', () => {
    const r = scoreQuizV2(q, [ans('p', { text: 'Эссэ' }), ans('f', { fileKeys: ['k1'] })]);
    expect(r.results.map((x) => [x.pointsAwarded, x.maxPoints, x.needsReview])).toEqual([
      [0, 2, true],
      [0, 2, true],
    ]);
    expect([r.earnedPoints, r.maxPoints, r.scorePercent, r.needsReview]).toEqual([0, 4, 0, true]);
  });

  it('хоосон үлдсэн бол needsReview үгүй; хязгаараас хэтэрвэл INVALID_ANSWERS', () => {
    expect(scoreQuizV2(q, []).needsReview).toBe(false);
    expect(answersMatchQuiz(q, [ans('p', { text: 'x'.repeat(51) })])).toBe(false);
    expect(answersMatchQuiz(q, [ans('f', { fileKeys: ['a', 'b', 'c'] })])).toBe(false);
  });
});

describe('scoreQuizV2 — scale, огноо, цаг', () => {
  it('scale: correctValue-тэй автомат; null бол 0 оноотой', () => {
    const q = quiz([scale('a', 4), scale('b', null)]);
    const r = scoreQuizV2(q, [ans('a', { value: '4' }), ans('b', { value: '2' })]);
    expect(r.results.map((x) => [x.pointsAwarded, x.maxPoints])).toEqual([
      [2, 2],
      [0, 0],
    ]);
    expect(scoreQuizV2(q, [ans('a', { value: '5' })]).earnedPoints).toBe(0);
    expect(answersMatchQuiz(q, [ans('a', { value: '9' })])).toBe(false);
    expect(answersMatchQuiz(q, [ans('a', { value: '2.5' })])).toBe(false);
  });

  it('date: жилтэй/жилгүй; жилгүй үед YYYY-MM-DD ирсэн ч MM-DD-ээр харьцуулна', () => {
    const withYear = quiz([{ ...base('d'), type: 'date', includeYear: true, correctValue: '2024-02-29' }]);
    expect(scoreQuizV2(withYear, [ans('d', { value: '2024-02-29' })]).earnedPoints).toBe(2);
    expect(scoreQuizV2(withYear, [ans('d', { value: '2023-02-28' })]).earnedPoints).toBe(0);
    expect(answersMatchQuiz(withYear, [ans('d', { value: '2023-02-30' })])).toBe(false);
    const noYear = quiz([{ ...base('d'), type: 'date', includeYear: false, correctValue: '12-25' }]);
    expect(scoreQuizV2(noYear, [ans('d', { value: '12-25' })]).earnedPoints).toBe(2);
    expect(scoreQuizV2(noYear, [ans('d', { value: '1999-12-25' })]).earnedPoints).toBe(2);
    expect(scoreQuizV2(noYear, [ans('d', { value: '12-26' })]).earnedPoints).toBe(0);
  });

  it('time: HH:mm; null correctValue 0 оноотой', () => {
    const q = quiz([
      { ...base('t'), type: 'time', correctValue: '09:30' },
      { ...base('u'), type: 'time', correctValue: null },
    ]);
    const r = scoreQuizV2(q, [ans('t', { value: '09:30' }), ans('u', { value: '10:00' })]);
    expect(r.results.map((x) => [x.pointsAwarded, x.maxPoints])).toEqual([
      [2, 2],
      [0, 0],
    ]);
    expect(scoreQuizV2(q, [ans('t', { value: '09:31' })]).earnedPoints).toBe(0);
    expect(answersMatchQuiz(q, [ans('t', { value: '25:00' })])).toBe(false);
  });
});

describe('scoreQuizV2 — grid', () => {
  it('points мөр бүрт: max = points × мөр; мөр бүр тусдаа "яг таг"', () => {
    const q = quiz([grid('g', 'gridMultiple', { r1: ['c1', 'c3'], r2: ['c2'] })]);
    const full = scoreQuizV2(q, [ans('g', { grid: { r1: ['c3', 'c1'], r2: ['c2'] } })]);
    expect([full.earnedPoints, full.maxPoints, full.scorePercent]).toEqual([4, 4, 100]);
    const half = scoreQuizV2(q, [ans('g', { grid: { r1: ['c1'], r2: ['c2'] } })]);
    expect([half.earnedPoints, half.maxPoints, half.scorePercent]).toEqual([2, 4, 50]);
    expect(scoreQuizV2(q, [ans('g', { grid: { r1: ['c1', 'c3', 'c2'] } })]).earnedPoints).toBe(0);
    expect(scoreQuizV2(q, []).maxPoints).toBe(4);
  });

  it('gridSingle: мөрөнд нэг сонголт; олон сонголт, байхгүй мөр/багана → INVALID_ANSWERS', () => {
    const q = quiz([grid('g', 'gridSingle', { r1: ['c1'], r2: ['c2'] })]);
    expect(scoreQuizV2(q, [ans('g', { grid: { r1: ['c1'], r2: ['c3'] } })]).earnedPoints).toBe(2);
    expect(answersMatchQuiz(q, [ans('g', { grid: { r1: ['c1', 'c2'] } })])).toBe(false);
    expect(answersMatchQuiz(q, [ans('g', { grid: { rX: ['c1'] } })])).toBe(false);
    expect(answersMatchQuiz(q, [ans('g', { grid: { r1: ['cX'] } })])).toBe(false);
  });

  it('зөв хариугүй мөр max-д орохгүй', () => {
    const r = scoreQuizV2(quiz([grid('g', 'gridSingle', { r1: ['c1'] })]), [ans('g', { grid: { r1: ['c1'] } })]);
    expect([r.earnedPoints, r.maxPoints]).toEqual([2, 2]);
  });
});

describe('scoreQuizV2 — нийт оноо', () => {
  it('scorePercent = floor, бөөрөнхийлөхгүй', () => {
    const q = quiz([single('a', ['a']), single('b', ['a']), single('c', ['a'])]);
    const r = scoreQuizV2(q, [ans('a', { optionIds: ['aa'] })]);
    expect([r.earnedPoints, r.maxPoints, r.scorePercent]).toEqual([2, 6, 33]);
  });

  it('points = 0 асуулт max-д орохгүй; бүгд 0 бол max = 0, scorePercent 0', () => {
    const q = quiz([single('a', ['a'], { points: 0 }), single('b', ['a'], { points: 5 })]);
    const r = scoreQuizV2(q, [ans('a', { optionIds: ['aa'] }), ans('b', { optionIds: ['ba'] })]);
    expect([r.earnedPoints, r.maxPoints, r.scorePercent]).toEqual([5, 5, 100]);
    const none = scoreQuizV2(quiz([single('a', ['a'], { points: 0 })]), [ans('a', { optionIds: ['aa'] })]);
    expect([none.earnedPoints, none.maxPoints, none.scorePercent, none.needsReview]).toEqual([0, 0, 0, false]);
    expect(scoreQuizV2(quiz([]), [])).toMatchObject({ results: [], earnedPoints: 0, maxPoints: 0, scorePercent: 0 });
  });

  it('visitedQuestionIds: үзээгүй асуулт results/max-д орохгүй; үзээгүй асуултын хариултыг үл тооно', () => {
    const q = quiz([single('a', ['a']), single('b', ['a'], { sectionId: S2 })], [S1, S2]);
    const answers = [ans('a', { optionIds: ['aa'] }), ans('b', { optionIds: ['ba'] })];
    const path = scoreQuizV2(q, answers, ['a']);
    expect(path.results.map((x) => x.questionId)).toEqual(['a']);
    expect([path.earnedPoints, path.maxPoints, path.scorePercent]).toEqual([2, 2, 100]);
    expect(scoreQuizV2(q, answers).maxPoints).toBe(4);
    expect(scoreQuizV2(q, answers, new Set(['a', 'b'])).maxPoints).toBe(4);
  });

  it('унших/гараар шалгах хольц: needsReview нэгдүүлнэ, max гараар шалгах points-ыг агуулна', () => {
    const q = quiz([single('a', ['a']), { ...base('p'), type: 'paragraph', maxLength: 100 }]);
    const r = scoreQuizV2(q, [ans('a', { optionIds: ['aa'] }), ans('p', { text: 'x' })]);
    expect([r.earnedPoints, r.maxPoints, r.scorePercent, r.needsReview]).toEqual([2, 4, 50, true]);
  });
});

describe('unansweredRequired', () => {
  it('зөвхөн заавал, үзсэн замын, хоосон асуултууд', () => {
    const q = quiz([
      single('a', ['a'], { required: true }),
      single('b', ['a'], { required: true }),
      { ...grid('g', 'gridSingle', {}), required: true },
      single('c', ['a'], { required: false }),
    ]);
    const given = [ans('a', { optionIds: ['aa'] }), ans('g', { grid: { r1: ['c1'] } })];
    expect(unansweredRequired(q, given)).toEqual(['b', 'g']);
    expect(unansweredRequired(q, given, ['a', 'g'])).toEqual(['g']);
  });
});

describe('quizV2Schema', () => {
  const valid = () => quiz([single('q1', ['a']), multiple('q2', ['b'])]);

  it('зөв quiz parse хийгдэнэ, текст trim хийгдэнэ', () => {
    const input = valid();
    input.questions[0]!.text = '  Асуулт  ';
    expect(quizV2Schema.parse(input).questions[0]!.text).toBe('Асуулт');
  });

  it('асуултыг section-ий дарааллаар (тогтвортой) эрэмбэлнэ', () => {
    const input = quiz([single('a', ['a'], { sectionId: S2 }), single('b', ['a']), single('c', ['a'], { sectionId: S2 })], [S1, S2]);
    expect(quizV2Schema.parse(input).questions.map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });

  const invalid = (mutate: (q: StoredQuizV2) => void) => {
    const input = valid();
    mutate(input);
    return quizV2Schema.safeParse(input).success;
  };

  it('хязгаарууд', () => {
    expect(invalid((q) => (q.sections = []))).toBe(false);
    expect(invalid((q) => (q.sections = Array.from({ length: 21 }, (_, i) => ({ ...q.sections[0]!, id: `s${i}` }))))).toBe(false);
    expect(invalid((q) => (q.questions[0]!.points = 101))).toBe(false);
    expect(invalid((q) => (q.questions[0]!.points = 1.5))).toBe(false);
    expect(invalid((q) => (q.settings.passPercent = 101))).toBe(false);
    expect(invalid((q) => (q.settings.maxAttempts = 0))).toBe(false);
    expect(invalid((q) => (q.settings.maxAttempts = 3))).toBe(true);
  });

  it('асуултын төрлөөр: grid 20×10, acceptedAnswers ≤20, paragraph ≤10000, file ≤50MB, scale 2–10', () => {
    const parse = (question: QuizQuestion) => quizV2Schema.safeParse(quiz([question])).success;
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, text: 'м' }));
    const cols = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, text: 'б' }));
    expect(parse({ ...grid('g', 'gridSingle', {}), rows: rows(20), columns: cols(10) } as QuizQuestion)).toBe(true);
    expect(parse({ ...grid('g', 'gridSingle', {}), rows: rows(21), columns: cols(10) } as QuizQuestion)).toBe(false);
    expect(parse({ ...grid('g', 'gridSingle', {}), rows: rows(20), columns: cols(11) } as QuizQuestion)).toBe(false);
    expect(parse(short('s', { acceptedAnswers: Array.from({ length: 20 }, (_, i) => `a${i}`) }))).toBe(true);
    expect(parse(short('s', { acceptedAnswers: Array.from({ length: 21 }, (_, i) => `a${i}`) }))).toBe(false);
    const para = (maxLength: number) => ({ ...base('p'), type: 'paragraph', maxLength }) as QuizQuestion;
    expect(parse(para(10_000))).toBe(true);
    expect(parse(para(10_001))).toBe(false);
    const file = (maxBytes: number, maxFiles = 1) => ({ ...base('f'), type: 'file', maxFiles, allowedMime: ['application/pdf'], maxBytes }) as QuizQuestion;
    expect(parse(file(50 * 1024 * 1024))).toBe(true);
    expect(parse(file(50 * 1024 * 1024 + 1))).toBe(false);
    expect(parse(file(1000, 11))).toBe(false);
    expect(parse({ ...scale('x', null), max: 10 } as QuizQuestion)).toBe(true);
    expect(parse({ ...scale('x', null), max: 11 } as QuizQuestion)).toBe(false);
    expect(parse({ ...scale('x', null), max: 1 } as QuizQuestion)).toBe(false);
    expect(parse({ ...scale('x', 6), max: 5 } as QuizQuestion)).toBe(false);
    expect(parse({ ...base('d'), type: 'date', includeYear: false, correctValue: '2024-01-01' } as QuizQuestion)).toBe(false);
    expect(parse({ ...base('d'), type: 'date', includeYear: false, correctValue: '02-29' } as QuizQuestion)).toBe(true);
    expect(parse({ ...base('t'), type: 'time', correctValue: '24:00' } as QuizQuestion)).toBe(false);
  });

  it('лавлагааны бүрэн бүтэн байдал: section, goToSectionId, зөв хариу, grid, давхардсан id', () => {
    expect(invalid((q) => (q.questions[0]!.sectionId = 'алга'))).toBe(false);
    expect(invalid((q) => (q.sections[0]!.next = { kind: 'section', sectionId: 'алга' }))).toBe(false);
    expect(invalid((q) => ((q.questions[0] as SingleQ).options[0]!.goToSectionId = 'алга'))).toBe(false);
    expect(invalid((q) => ((q.questions[0] as SingleQ).options[0]!.goToSectionId = 'submit'))).toBe(true);
    expect(invalid((q) => ((q.questions[0] as SingleQ).correctOptionIds = ['алга']))).toBe(false);
    expect(invalid((q) => (q.questions[1]!.id = 'q1'))).toBe(false);
    expect(invalid((q) => (q.sections.push({ ...q.sections[0]!, id: 'submit' })))).toBe(false);
    expect(quizV2Schema.safeParse(quiz([grid('g', 'gridSingle', { rX: ['c1'] })])).success).toBe(false);
    expect(quizV2Schema.safeParse(quiz([grid('g', 'gridSingle', { r1: ['cX'] })])).success).toBe(false);
  });

  it('үл мэдэгдэх талбар, хуучин хэлбэр татгалзана (strict)', () => {
    expect(invalid((q) => ((q as unknown as Record<string, unknown>).extra = 1))).toBe(false);
    expect(quizV2Schema.safeParse({ passPercent: 70, questions: [] }).success).toBe(false);
  });

  it('QuizInputV2: хуучин хэлбэрийг v2 болгоно, v2-ийг хэвээр', () => {
    const legacy = QuizInputV2.parse({
      passPercent: 55,
      questions: [{ text: 'Нэг', multiple: false, options: [{ text: 'a', correct: true }, { text: 'b', correct: false }] }],
    });
    expect(legacy).toMatchObject({ version: 2, settings: { passPercent: 55, maxAttempts: null, showCorrect: 'never' } });
    expect(legacy.questions[0]).toMatchObject({ type: 'single', points: 1, sectionId: legacy.sections[0]!.id });
    expect(quizV2Schema.safeParse(legacy).success).toBe(true);
    expect(QuizInputV2.parse(valid()).questions).toHaveLength(2);
    expect(QuizInputV2.safeParse({ passPercent: 101, questions: [] }).success).toBe(false);
    expect(QuizInputV2.safeParse({ markdown: 'x' }).success).toBe(false);
  });
});

describe('toQuizViewV2 — learner-т зөв хариу гарахгүй', () => {
  it('бүх төрөлд зөв хариу, feedback байхгүй; салаалалт (goToSectionId) үлдэнэ', () => {
    const full = quiz([
      single('s', ['a'], { options: [{ ...opt('sa'), goToSectionId: 'submit' }] }),
      multiple('m', ['a']),
      short('t'),
      scale('c', 3),
      grid('g', 'gridMultiple', { r1: ['c1'] }),
      { ...base('d'), type: 'date', includeYear: true, correctValue: '2024-01-01' },
      { ...base('h'), type: 'time', correctValue: '10:00' },
      { ...base('p'), type: 'paragraph', maxLength: 10 },
    ]);
    const json = JSON.stringify(toQuizViewV2(full));
    for (const key of ['correctOptionIds', 'acceptedAnswers', 'numericTolerance', 'correctValue', '"correct"', 'feedback']) {
      expect(json).not.toContain(key);
    }
    expect(json).toContain('"goToSectionId":"submit"');
    expect(toQuizViewV2(full).questions).toHaveLength(8);
  });
});

describe('quizProblems', () => {
  it('асуултгүй, хоосон section', () => {
    expect(quizProblems(quiz([]))).toEqual(['Quiz-д асуулт алга']);
    expect(quizProblems(quiz([single('a', ['a'])], [S1, S2]))).toEqual(['2-р хэсэг: асуулт алга']);
  });

  it('зөв хариугүй автомат асуулт бүрийн төрлөөр', () => {
    const problems = quizProblems(
      quiz([
        single('a', []),
        short('b', { acceptedAnswers: [] }),
        scale('c', null),
        { ...base('d'), type: 'date', includeYear: true, correctValue: null },
        { ...base('e'), type: 'time', correctValue: null },
        grid('g', 'gridSingle', { r1: ['c1'] }),
      ]),
    );
    expect(problems).toEqual([
      '1-р асуулт (нэг сонголттой): зөв хариулт сонгоогүй',
      '2-р асуулт (богино хариулт): зөв хариулт оруулаагүй (эсвэл гараар шалгахаар тохируулна уу)',
      '3-р асуулт (шугаман хэмжүүр): оноотой боловч зөв утга тохируулаагүй',
      '4-р асуулт (огноо): оноотой боловч зөв хариулт тохируулаагүй',
      '5-р асуулт (цаг): оноотой боловч зөв хариулт тохируулаагүй',
      '6-р асуулт (нэг сонголттой grid): зөв хариулт сонгоогүй мөр байна',
    ]);
  });

  it('0 оноотой scale, гараар шалгах төрлүүд, hybrid асуултад гомдол байхгүй', () => {
    expect(
      quizProblems(
        quiz([
          { ...scale('c', null), points: 0 },
          short('b', { acceptedAnswers: [], gradingMode: 'manual' }),
          short('h', { acceptedAnswers: [], gradingMode: 'hybrid' }),
          { ...base('p'), type: 'paragraph', maxLength: 100 },
          { ...base('f'), type: 'file', maxFiles: 1, allowedMime: [], maxBytes: 100 },
        ]),
      ),
    ).toEqual([]);
  });

  it('хоосон асуулт/сонголт, дутуу сонголт', () => {
    const q = single('a', ['a'], { text: ' ' }) as SingleQ;
    q.options = [{ ...q.options[0]!, text: '' }];
    expect(quizProblems(quiz([q]))).toEqual(['1-р асуулт (нэг сонголттой): асуулт хоосон', '1-р асуулт (нэг сонголттой): дор хаяж 2 сонголт', '1-р асуулт (нэг сонголттой): хоосон сонголт']);
  });
});
