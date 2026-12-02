import { z } from 'zod';

/**
 * Quiz v2 (Google Form хэлбэр) — ticket 49. Төрөл/талбарын нэр docs/SPEC.md "Quiz v2" хэсэгтэй ЯГ ижил;
 * ticket 50–56 эдгээр нэрэнд найддаг тул өөрчлөхгүй.
 *
 * Нэг zod schema (`quizV2Schema`) нь багшийн оруулах input ба `lessons.content` (хадгалах хэлбэр) хоёрт хоёуланд нь.
 * Input-д бүх id (section, question, option, row, column) заавал ирнэ (editor-т `crypto.randomUUID()`) — тэгснээр
 * хоорондын лавлагаа (`sectionId`, `goToSectionId`, `correct`…) id-аар тогтвортой. Parse хийх үед текст trim хийгдэж,
 * асуултууд section-ий дарааллаар эрэмбэлэгдэнэ. Ноорог хадгалахад дутуу (хоосон сонголт, зөв хариугүй) байж болно —
 * илгээхэд бэлэн эсэхийг API-ийн `problems()` шалгана; энд зөвхөн бүтэц, хязгаар, лавлагааны бүрэн бүтэн байдал.
 */

// ---- хязгаарууд ------------------------------------------------------------------

export const QUIZ_V2_MAX_SECTIONS = 20;
export const QUIZ_V2_MAX_QUESTIONS = 100;
export const QUIZ_V2_MAX_OPTIONS = 10;
export const QUIZ_V2_MAX_GRID_ROWS = 20;
export const QUIZ_V2_MAX_GRID_COLUMNS = 10;
export const QUIZ_V2_MAX_ACCEPTED_ANSWERS = 20;
export const QUIZ_V2_MAX_POINTS = 100;
export const QUIZ_V2_PARAGRAPH_MAX_LENGTH = 10_000;
export const QUIZ_V2_SHORT_MAX_LENGTH = 500;
export const QUIZ_V2_FILE_MAX_FILES = 10;
export const QUIZ_V2_FILE_MAX_BYTES = 50 * 1024 * 1024;
export const QUIZ_V2_FILE_DEFAULT_BYTES = 10 * 1024 * 1024;
export const QUIZ_V2_FILE_MAX_MIME = 20;
export const QUIZ_V2_SCALE_MAX = 10;

/** Option-ий `goToSectionId` ба section-ий `next.kind: 'submit'`-тай ижил утга: "илгээх". */
export const QUIZ_GO_TO_SUBMIT = 'submit';

// ---- төрлүүд (SPEC) --------------------------------------------------------------

export type QuizMedia = { kind: 'image'; fileKey: string } | { kind: 'youtube'; videoId: string };

export type QuizReleaseMode = 'immediate' | 'manual';
export type QuizShowCorrect = 'never' | 'afterPass' | 'always';

export interface QuizSettings {
  passPercent: number;
  maxAttempts: number | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  releaseMode: QuizReleaseMode;
  showMissed: boolean;
  showCorrect: QuizShowCorrect;
  showPoints: boolean;
}

export type QuizSectionNext = { kind: 'next' } | { kind: 'section'; sectionId: string } | { kind: 'submit' };

export interface QuizSection {
  id: string;
  title: string;
  description: string;
  media: QuizMedia | null;
  next: QuizSectionNext;
}

export type QuizGradingMode = 'auto' | 'hybrid' | 'manual';

export interface QuizOptionBase {
  id: string;
  text: string;
  media: QuizMedia | null;
}
export interface QuizBranchOption extends QuizOptionBase {
  /** Өөр section id, `'submit'` (илгээх), эсвэл null (section-ий `next`-ийг дага) */
  goToSectionId: string | null;
}
export interface QuizGridRow {
  id: string;
  text: string;
}
export interface QuizGridColumn {
  id: string;
  text: string;
}

export interface QuizQuestionBase {
  id: string;
  sectionId: string;
  text: string;
  description: string;
  required: boolean;
  /** 0–100, бүхэл */
  points: number;
  media: QuizMedia | null;
  feedback: { correct: string; incorrect: string };
}

export type QuizQuestionType =
  | 'single'
  | 'dropdown'
  | 'multiple'
  | 'short'
  | 'paragraph'
  | 'scale'
  | 'gridSingle'
  | 'gridMultiple'
  | 'date'
  | 'time'
  | 'file';

export type QuizQuestion = QuizQuestionBase &
  (
    | { type: 'single' | 'dropdown'; options: QuizBranchOption[]; correctOptionIds: string[] }
    | { type: 'multiple'; options: QuizOptionBase[]; correctOptionIds: string[] }
    | { type: 'short'; acceptedAnswers: string[]; numericTolerance: number | null; gradingMode: QuizGradingMode }
    | { type: 'paragraph'; maxLength: number }
    | { type: 'scale'; min: 0 | 1; max: number; minLabel: string; maxLabel: string; correctValue: number | null }
    | {
        type: 'gridSingle' | 'gridMultiple';
        rows: QuizGridRow[];
        columns: QuizGridColumn[];
        correct: Record<string, string[]>;
      }
    | { type: 'date'; includeYear: boolean; correctValue: string | null }
    | { type: 'time'; correctValue: string | null }
    | { type: 'file'; maxFiles: number; allowedMime: string[]; maxBytes: number }
  );

/** `lessons.content` (type = QUIZ) */
export interface StoredQuizV2 {
  version: 2;
  settings: QuizSettings;
  /** ≥1, ≤20 */
  sections: QuizSection[];
  /** Section-ий дарааллаар; `question.sectionId` */
  questions: QuizQuestion[];
}

/** Learner-ийн нэг асуултад өгсөн хариулт. Төрлөөр: сонголт → `optionIds`; short/paragraph → `text`; scale/date/time → `value`; grid → `grid`; file → `fileKeys`. */
export interface QuizAnswerV2 {
  questionId: string;
  optionIds?: string[];
  text?: string;
  /** scale: бүхэл тоо (текстээр, жишээ `'4'`); date: `YYYY-MM-DD` | `MM-DD`; time: `HH:mm` */
  value?: string;
  grid?: Record<string, string[]>;
  fileKeys?: string[];
}

/** Асуулт бүрийн үр дүн (attempt-д хадгалагдана). */
export interface QuizQuestionResult {
  questionId: string;
  pointsAwarded: number;
  maxPoints: number;
  needsReview: boolean;
  comment: string;
}

// ---- learner-д харуулах view (зөв хариугүй) ---------------------------------------

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * Learner-д очих асуулт: зөв хариу (`correctOptionIds`, `acceptedAnswers`, `numericTolerance`, `correct`,
 * `correctValue`) ба `feedback` ХЭЗЭЭ Ч ороогүй. `goToSectionId` (салаалалт) нь навигаци тул үлдэнэ.
 */
export type QuizQuestionView = DistributiveOmit<
  QuizQuestion,
  'feedback' | 'correctOptionIds' | 'acceptedAnswers' | 'numericTolerance' | 'correct' | 'correctValue'
>;

export interface QuizViewV2 {
  version: 2;
  settings: QuizSettings;
  sections: QuizSection[];
  questions: QuizQuestionView[];
}

// ---- zod schema ------------------------------------------------------------------

const id = z.string().trim().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);

const mediaSchema: z.ZodType<QuizMedia, z.ZodTypeDef, unknown> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('image'), fileKey: z.string().trim().min(1).max(300) }).strict(),
  z.object({ kind: z.literal('youtube'), videoId: z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/, 'YouTube video id буруу байна') }).strict(),
]);
const media = mediaSchema.nullable();

const settingsSchema = z
  .object({
    passPercent: z.number().int().min(0).max(100),
    maxAttempts: z.number().int().min(1).max(100).nullable(),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
    releaseMode: z.enum(['immediate', 'manual']),
    showMissed: z.boolean(),
    showCorrect: z.enum(['never', 'afterPass', 'always']),
    showPoints: z.boolean(),
  })
  .strict();

const sectionSchema = z
  .object({
    id,
    title: text(200),
    description: text(2000),
    media,
    next: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('next') }).strict(),
      z.object({ kind: z.literal('section'), sectionId: id }).strict(),
      z.object({ kind: z.literal('submit') }).strict(),
    ]),
  })
  .strict();

const optionBase = { id, text: text(500), media };
const rowOrColumn = z.object({ id, text: text(500) }).strict();

const questionBase = {
  id,
  sectionId: id,
  text: text(2000),
  description: text(2000),
  required: z.boolean(),
  points: z.number().int().min(0).max(QUIZ_V2_MAX_POINTS),
  media,
  feedback: z.object({ correct: text(1000), incorrect: text(1000) }).strict(),
};

const DATE_FULL = /^\d{4}-\d{2}-\d{2}$/;
const DATE_NO_YEAR = /^\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** `YYYY-MM-DD` / `MM-DD` бодит хуанлийн огноо эсэх (`02-29` зөвшөөрнө — жил байхгүй). */
export function isValidQuizDate(value: string, includeYear: boolean): boolean {
  if (includeYear ? !DATE_FULL.test(value) : !DATE_NO_YEAR.test(value)) return false;
  const [y, m, d] = includeYear ? value.split('-').map(Number) : [2000, ...value.split('-').map(Number)];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
export const isValidQuizTime = (value: string): boolean => TIME.test(value);

const questionSchema = z.discriminatedUnion('type', [
  z
    .object({
      ...questionBase,
      type: z.enum(['single', 'dropdown']),
      options: z.array(z.object({ ...optionBase, goToSectionId: id.nullable() }).strict()).max(QUIZ_V2_MAX_OPTIONS),
      correctOptionIds: z.array(id).max(QUIZ_V2_MAX_OPTIONS),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('multiple'),
      options: z.array(z.object(optionBase).strict()).max(QUIZ_V2_MAX_OPTIONS),
      correctOptionIds: z.array(id).max(QUIZ_V2_MAX_OPTIONS),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('short'),
      acceptedAnswers: z.array(text(QUIZ_V2_SHORT_MAX_LENGTH)).max(QUIZ_V2_MAX_ACCEPTED_ANSWERS),
      numericTolerance: z.number().min(0).finite().nullable(),
      gradingMode: z.enum(['auto', 'hybrid', 'manual']),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('paragraph'),
      maxLength: z.number().int().min(1).max(QUIZ_V2_PARAGRAPH_MAX_LENGTH),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('scale'),
      min: z.union([z.literal(0), z.literal(1)]),
      max: z.number().int().min(2).max(QUIZ_V2_SCALE_MAX),
      minLabel: text(100),
      maxLabel: text(100),
      correctValue: z.number().int().nullable(),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.enum(['gridSingle', 'gridMultiple']),
      rows: z.array(rowOrColumn).max(QUIZ_V2_MAX_GRID_ROWS),
      columns: z.array(rowOrColumn).max(QUIZ_V2_MAX_GRID_COLUMNS),
      correct: z.record(id, z.array(id).max(QUIZ_V2_MAX_GRID_COLUMNS)),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('date'),
      includeYear: z.boolean(),
      correctValue: z.string().trim().max(10).nullable(),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('time'),
      correctValue: z.string().trim().max(5).nullable(),
    })
    .strict(),
  z
    .object({
      ...questionBase,
      type: z.literal('file'),
      maxFiles: z.number().int().min(1).max(QUIZ_V2_FILE_MAX_FILES),
      allowedMime: z.array(z.string().trim().min(1).max(100)).max(QUIZ_V2_FILE_MAX_MIME),
      maxBytes: z.number().int().min(1).max(QUIZ_V2_FILE_MAX_BYTES),
    })
    .strict(),
]);

const dup = (ids: string[]) => ids.length !== new Set(ids).size;

/**
 * `quizV2Schema` — input ба хадгалах хэлбэр. Тусдаа export нь тестэд/дуудагчид: input parse → `StoredQuizV2`.
 */
export const quizV2Schema: z.ZodType<StoredQuizV2, z.ZodTypeDef, unknown> = z
  .object({
    version: z.literal(2),
    settings: settingsSchema,
    sections: z.array(sectionSchema).min(1).max(QUIZ_V2_MAX_SECTIONS),
    questions: z.array(questionSchema).max(QUIZ_V2_MAX_QUESTIONS),
  })
  .strict()
  .superRefine((quiz, ctx) => {
    const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    const sectionIds = new Set(quiz.sections.map((s) => s.id));
    if (dup(quiz.sections.map((s) => s.id))) bad(['sections'], 'Section id давхардсан байна');
    if (dup(quiz.questions.map((q) => q.id))) bad(['questions'], 'Асуултын id давхардсан байна');
    quiz.sections.forEach((s, i) => {
      if (s.id === QUIZ_GO_TO_SUBMIT) bad(['sections', i, 'id'], `Section id "${QUIZ_GO_TO_SUBMIT}" байж болохгүй`);
      if (s.next.kind === 'section' && !sectionIds.has(s.next.sectionId)) bad(['sections', i, 'next'], 'Үргэлжлэх section олдсонгүй');
    });
    quiz.questions.forEach((q, i) => {
      const at = (...p: (string | number)[]) => ['questions', i, ...p];
      if (!sectionIds.has(q.sectionId)) bad(at('sectionId'), 'Асуултын section олдсонгүй');
      switch (q.type) {
        case 'single':
        case 'dropdown':
        case 'multiple': {
          const optionIds = q.options.map((o) => o.id);
          if (dup(optionIds)) bad(at('options'), 'Сонголтын id давхардсан байна');
          if (dup(q.correctOptionIds)) bad(at('correctOptionIds'), 'Зөв сонголт давхардсан байна');
          if (q.correctOptionIds.some((c) => !optionIds.includes(c))) bad(at('correctOptionIds'), 'Зөв хариулт сонголтод байхгүй байна');
          if (q.type !== 'multiple') {
            q.options.forEach((o, j) => {
              const g = (o as QuizBranchOption).goToSectionId;
              if (g !== null && g !== QUIZ_GO_TO_SUBMIT && !sectionIds.has(g)) bad(at('options', j, 'goToSectionId'), 'Очих section олдсонгүй');
            });
          }
          break;
        }
        case 'scale':
          if (q.correctValue !== null && (q.correctValue < q.min || q.correctValue > q.max)) bad(at('correctValue'), 'Зөв утга хэмжүүрийн хүрээнээс гадуур байна');
          break;
        case 'gridSingle':
        case 'gridMultiple': {
          const rowIds = q.rows.map((r) => r.id);
          const colIds = q.columns.map((c) => c.id);
          if (dup(rowIds) || dup(colIds)) bad(at('rows'), 'Мөр/баганын id давхардсан байна');
          for (const [rowId, cols] of Object.entries(q.correct)) {
            if (!rowIds.includes(rowId)) bad(at('correct', rowId), 'Зөв хариулт байхгүй мөрийг заасан байна');
            if (cols.some((c) => !colIds.includes(c)) || dup(cols)) bad(at('correct', rowId), 'Зөв хариулт баганад байхгүй эсвэл давхардсан байна');
          }
          break;
        }
        case 'date':
          if (q.correctValue !== null && !isValidQuizDate(q.correctValue, q.includeYear)) bad(at('correctValue'), q.includeYear ? 'Огноо YYYY-MM-DD хэлбэртэй байна' : 'Огноо MM-DD хэлбэртэй байна');
          break;
        case 'time':
          if (q.correctValue !== null && !isValidQuizTime(q.correctValue)) bad(at('correctValue'), 'Цаг HH:mm хэлбэртэй байна');
          break;
        default:
          break;
      }
    });
  })
  .transform((quiz): StoredQuizV2 => {
    // Асуултуудыг section-ий дарааллаар (тогтвортой) эрэмбэлнэ.
    const order = new Map(quiz.sections.map((s, i) => [s.id, i]));
    const questions = quiz.questions
      .map((q, i) => ({ q, i }))
      .sort((a, b) => (order.get(a.q.sectionId)! - order.get(b.q.sectionId)!) || a.i - b.i)
      .map(({ q }) => q);
    return { ...quiz, questions };
  }) as z.ZodType<StoredQuizV2, z.ZodTypeDef, unknown>;

/** `quizV2Schema`-ийн хадгалах хэлбэрийн нэр (ижил schema). */
export const storedQuizV2Schema = quizV2Schema;

/** Learner-ийн хариултын бүтэц (хэлбэр л шалгана; асуулттай таарах эсэхийг `scoreQuizV2` шалгана). */
export const quizAnswerV2Schema: z.ZodType<QuizAnswerV2, z.ZodTypeDef, unknown> = z
  .object({
    questionId: id,
    optionIds: z.array(id).max(QUIZ_V2_MAX_OPTIONS).optional(),
    text: z.string().max(QUIZ_V2_PARAGRAPH_MAX_LENGTH).optional(),
    value: z.string().max(10).optional(),
    grid: z.record(id, z.array(id).max(QUIZ_V2_MAX_GRID_COLUMNS)).optional(),
    fileKeys: z.array(z.string().min(1).max(300)).max(QUIZ_V2_FILE_MAX_FILES).optional(),
  })
  .strict();

// ---- хөрвүүлэлт ------------------------------------------------------------------

export const QUIZ_V2_DEFAULT_SETTINGS: QuizSettings = {
  passPercent: 70,
  maxAttempts: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  releaseMode: 'immediate',
  showMissed: false,
  showCorrect: 'never',
  showPoints: false,
};

/** Learner-д зориулсан view: зөв хариу, feedback-гүй (`QuizQuestionView`). */
export function toQuizViewV2(quiz: StoredQuizV2): QuizViewV2 {
  return {
    version: 2,
    settings: quiz.settings,
    sections: quiz.sections,
    questions: quiz.questions.map((q): QuizQuestionView => {
      const { feedback: _feedback, ...rest } = q;
      void _feedback;
      switch (rest.type) {
        case 'single':
        case 'dropdown':
        case 'multiple': {
          const { correctOptionIds: _c, ...view } = rest;
          void _c;
          return view;
        }
        case 'short': {
          const { acceptedAnswers: _a, numericTolerance: _n, ...view } = rest;
          void _a;
          void _n;
          return view;
        }
        case 'scale':
        case 'date':
        case 'time': {
          const { correctValue: _v, ...view } = rest;
          void _v;
          return view;
        }
        case 'gridSingle':
        case 'gridMultiple': {
          const { correct: _g, ...view } = rest;
          void _g;
          return view;
        }
        default:
          return rest;
      }
    }),
  };
}

// ---- оноолох (ticket 50; SPEC: grid max = points × мөр) ----------------------------

export interface QuizScoreV2 {
  results: QuizQuestionResult[];
  earnedPoints: number;
  maxPoints: number;
  /** floor(earned / max × 100); max = 0 үед 0 */
  scorePercent: number;
  /** Ямар нэг асуулт гараар шалгуулах шаардлагатай */
  needsReview: boolean;
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const sa = new Set(a);
  return sa.size === new Set(b).size && [...sa].every((x) => b.includes(x));
};

/** Богино хариултын харьцуулалт: trim, давхар зай → нэг, том жижиг үсэг ялгахгүй. */
export function normalizeShortAnswer(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}
const norm = normalizeShortAnswer;

function parseNumber(value: string): number | null {
  const v = value.trim().replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Богино хариулт `acceptedAnswers`-тэй таарах эсэх (текст эсвэл `numericTolerance`-той тоон; "3,14" = 3.14). */
export function shortAnswerMatches(answer: string, acceptedAnswers: string[], numericTolerance: number | null): boolean {
  const normalized = normalizeShortAnswer(answer);
  if (!normalized) return false;
  const given = numericTolerance === null ? null : parseNumber(normalized);
  return acceptedAnswers.some((accepted) => {
    if (normalizeShortAnswer(accepted) === normalized) return true;
    if (given === null || numericTolerance === null) return false;
    const target = parseNumber(accepted);
    return target !== null && Math.abs(given - target) <= numericTolerance + 1e-9;
  });
}

const shortMatches = (q: Extract<QuizQuestion, { type: 'short' }>, text: string): boolean =>
  shortAnswerMatches(text, q.acceptedAnswers, q.numericTolerance);

/** Огноо: жилгүй асуултад `YYYY-MM-DD` ирвэл `MM-DD` болгоно. */
function normalizeDate(value: string, includeYear: boolean): string {
  const v = value.trim();
  return !includeYear && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(5) : v;
}

/** Нэг асуултын үр дүн (хариулаагүй бол `answer` = undefined). */
function scoreQuestion(q: QuizQuestion, answer: QuizAnswerV2 | undefined): QuizQuestionResult {
  const done = (pointsAwarded: number, maxPoints: number, needsReview = false): QuizQuestionResult => ({
    questionId: q.id,
    pointsAwarded,
    maxPoints,
    needsReview,
    comment: '',
  });
  const P = q.points;
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      // Зөв хариу тохируулаагүй бол 0 оноотой асуулт шиг (SPEC)
      if (q.correctOptionIds.length === 0) return done(0, 0);
      return done(sameSet(answer?.optionIds ?? [], q.correctOptionIds) ? P : 0, P);
    case 'short': {
      const text = answer?.text ?? '';
      const answered = norm(text) !== '';
      if (q.gradingMode === 'manual') return done(0, P, answered);
      if (q.gradingMode === 'auto' && q.acceptedAnswers.length === 0) return done(0, 0);
      if (shortMatches(q, text)) return done(P, P);
      return done(0, P, q.gradingMode === 'hybrid' && answered);
    }
    case 'paragraph':
      return done(0, P, norm(answer?.text ?? '') !== '');
    case 'file':
      return done(0, P, (answer?.fileKeys?.length ?? 0) > 0);
    case 'scale':
      return q.correctValue === null
        ? done(0, 0)
        : done(answer?.value !== undefined && Number(answer.value) === q.correctValue ? P : 0, P);
    case 'date':
      return q.correctValue === null
        ? done(0, 0)
        : done(answer?.value !== undefined && normalizeDate(String(answer.value), q.includeYear) === q.correctValue ? P : 0, P);
    case 'time':
      return q.correctValue === null ? done(0, 0) : done(answer?.value !== undefined && String(answer.value).trim() === q.correctValue ? P : 0, P);
    case 'gridSingle':
    case 'gridMultiple': {
      // Зөв хариугүй мөр max-д орохгүй
      const keyed = q.rows.filter((row) => (q.correct[row.id]?.length ?? 0) > 0);
      let awarded = 0;
      for (const row of keyed) if (sameSet(answer?.grid?.[row.id] ?? [], q.correct[row.id] ?? [])) awarded += P;
      return done(awarded, P * keyed.length);
    }
  }
}

/**
 * Learner-ийн үзсэн замын (branching) асуултууд: section-уудыг дарааллаар, сонголтын `goToSectionId` →
 * section-ий `next` дүрмээр. Давтагдсан section-д зогсоно (гогцоо хамгаалалт).
 */
export function quizVisitedQuestions(quiz: StoredQuizV2, answers: QuizAnswerV2[]): QuizQuestion[] {
  const byId = new Map(answers.map((a) => [a.questionId, a]));
  const visited: QuizQuestion[] = [];
  const seen = new Set<string>();
  let idx = 0;
  while (idx >= 0 && idx < quiz.sections.length) {
    const section = quiz.sections[idx]!;
    if (seen.has(section.id)) break;
    seen.add(section.id);
    const qs = quiz.questions.filter((q) => q.sectionId === section.id);
    visited.push(...qs);
    let target: string | null | undefined;
    for (const q of qs) {
      if (q.type !== 'single' && q.type !== 'dropdown') continue;
      const picked = byId.get(q.id)?.optionIds?.[0];
      const goTo = q.options.find((o) => o.id === picked)?.goToSectionId;
      if (goTo) {
        target = goTo;
        break;
      }
    }
    if (target === undefined) {
      const n = section.next;
      target = n.kind === 'next' ? (quiz.sections[idx + 1]?.id ?? 'submit') : n.kind === 'section' ? n.sectionId : 'submit';
    }
    if (target === 'submit') break;
    idx = quiz.sections.findIndex((s) => s.id === target);
  }
  return visited;
}

/** `visitedQuestionIds` өгвөл замыг дахин тооцохгүй (жишээ нь 52-ийн `computeVisitedPath`-аас). */
export function scoreQuizV2(quiz: StoredQuizV2, answers: QuizAnswerV2[], visitedQuestionIds?: Iterable<string>): QuizScoreV2 {
  const byId = new Map(answers.map((a) => [a.questionId, a]));
  const visited = visitedQuestionIds ? new Set(visitedQuestionIds) : null;
  const path = visited ? quiz.questions.filter((q) => visited.has(q.id)) : quizVisitedQuestions(quiz, answers);
  const results = path.map((q) => scoreQuestion(q, byId.get(q.id)));
  const earnedPoints = results.reduce((s, r) => s + r.pointsAwarded, 0);
  const maxPoints = results.reduce((s, r) => s + r.maxPoints, 0);
  return {
    results,
    earnedPoints,
    maxPoints,
    scorePercent: maxPoints === 0 ? 0 : Math.floor((earnedPoints * 100) / maxPoints),
    needsReview: results.some((r) => r.needsReview),
  };
}
