import {
  isValidQuizDate,
  isValidQuizTime,
  type QuizAnswerInput,
  type QuizAnswerV2,
  type QuizQuestion,
  type QuizQuestionResult,
  type StoredQuizV2,
} from '@lms/shared';
import { LearningErrors as E } from './errors';

export interface QuizScoreV2 {
  /** Үзсэн замын асуулт бүрийн үр дүн (quiz-ийн дарааллаар) */
  results: QuizQuestionResult[];
  earned: number;
  /** Зөвхөн үзсэн замын `points > 0` (зөв хариутай) асуултуудын нийлбэр. 0 бол оноогүй quiz */
  max: number;
  /** floor(earned / max × 100); max = 0 бол 0 */
  scorePercent: number;
  /** Дор хаяж нэг хариулт гараар шалгуулах ёстой → attempt `PENDING_REVIEW` */
  needsReview: boolean;
}

// ---- хариултын шалгалт -------------------------------------------------------------

/** Асуулт бүрт ирсэн хариултыг шалгаж Map болгоно. Буруу бол 400 `INVALID_ANSWERS`. */
function indexAnswers(quiz: StoredQuizV2, input: QuizAnswerV2[]): Map<string, QuizAnswerV2> {
  const byQuestion = new Map(quiz.questions.map((q) => [q.id, q]));
  const given = new Map<string, QuizAnswerV2>();
  for (const a of input) {
    const q = byQuestion.get(a.questionId);
    if (!q || given.has(a.questionId)) throw E.invalidAnswers();
    validateAnswer(q, a);
    given.set(a.questionId, a);
  }
  return given;
}

function uniqueSubset(ids: string[] | undefined, valid: Set<string>): boolean {
  if (!ids) return true;
  return new Set(ids).size === ids.length && ids.every((id) => valid.has(id));
}

function validateAnswer(q: QuizQuestion, a: QuizAnswerV2): void {
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      if (!uniqueSubset(a.optionIds, new Set(q.options.map((o) => o.id)))) throw E.invalidAnswers();
      if (q.type !== 'multiple' && (a.optionIds?.length ?? 0) > 1) throw E.invalidAnswers();
      return;
    case 'short':
      if (a.text !== undefined && a.text.length > 500) throw E.invalidAnswers();
      return;
    case 'paragraph':
      if (a.text !== undefined && a.text.length > q.maxLength) throw E.invalidAnswers();
      return;
    case 'scale': {
      if (a.value === undefined || a.value === '') return;
      const n = Number(a.value);
      if (!Number.isInteger(n) || n < q.min || n > q.max) throw E.invalidAnswers();
      return;
    }
    case 'date':
      if (a.value && !isValidQuizDate(normalizeDate(a.value, q.includeYear), q.includeYear)) throw E.invalidAnswers();
      return;
    case 'time':
      if (a.value && !isValidQuizTime(a.value)) throw E.invalidAnswers();
      return;
    case 'gridSingle':
    case 'gridMultiple': {
      if (!a.grid) return;
      const rows = new Set(q.rows.map((r) => r.id));
      const cols = new Set(q.columns.map((c) => c.id));
      for (const [rowId, picked] of Object.entries(a.grid)) {
        if (!rows.has(rowId) || !uniqueSubset(picked, cols)) throw E.invalidAnswers();
        if (q.type === 'gridSingle' && picked.length > 1) throw E.invalidAnswers();
      }
      return;
    }
    case 'file':
      if ((a.fileKeys?.length ?? 0) > q.maxFiles) throw E.invalidAnswers();
      return;
  }
}

// ---- нэг асуултын оноо -------------------------------------------------------------

/** Огноо: `includeYear = false` үед `YYYY-MM-DD` ирсэн ч `MM-DD` болгоно. */
function normalizeDate(value: string, includeYear: boolean): string {
  const v = value.trim();
  return !includeYear && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(5) : v;
}

/** Богино хариултын харьцуулалт: trim, давхар зай → нэг, том жижиг үсэг ялгахгүй. */
export function normalizeShortAnswer(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function parseNumber(value: string): number | null {
  const v = value.trim().replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Богино хариулт `acceptedAnswers`-тэй таарах эсэх (текст эсвэл `numericTolerance`-той тоон). */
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

const sameSet = (a: string[], b: string[]) => a.length === new Set(a).size && a.length === b.length && a.every((x) => b.includes(x));

const result = (q: QuizQuestion, pointsAwarded: number, maxPoints: number, needsReview = false): QuizQuestionResult => ({
  questionId: q.id,
  pointsAwarded,
  maxPoints,
  needsReview,
  comment: '',
});

/** Зөв хариугүй (автомат шалгах боломжгүй) асуулт — 0 оноотой асуулттай адил: max-д орохгүй. */
function scoreQuestion(q: QuizQuestion, a: QuizAnswerV2 | undefined): QuizQuestionResult {
  const points = q.points;
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple': {
      if (q.correctOptionIds.length === 0) return result(q, 0, 0);
      const picked = a?.optionIds ?? [];
      return result(q, sameSet(picked, q.correctOptionIds) ? points : 0, points);
    }
    case 'short': {
      const text = a?.text ?? '';
      const answered = text.trim().length > 0;
      if (q.gradingMode === 'manual') return result(q, 0, points, answered);
      const matches = answered && shortAnswerMatches(text, q.acceptedAnswers, q.numericTolerance);
      if (q.gradingMode === 'hybrid') return result(q, matches ? points : 0, points, answered && !matches);
      return q.acceptedAnswers.length === 0 ? result(q, 0, 0) : result(q, matches ? points : 0, points);
    }
    case 'paragraph':
      return result(q, 0, points, (a?.text ?? '').trim().length > 0);
    case 'file':
      return result(q, 0, points, (a?.fileKeys?.length ?? 0) > 0);
    case 'scale': {
      if (q.correctValue === null) return result(q, 0, 0);
      const ok = a?.value !== undefined && a.value !== '' && Number(a.value) === q.correctValue;
      return result(q, ok ? points : 0, points);
    }
    case 'date': {
      if (q.correctValue === null) return result(q, 0, 0);
      const ok = !!a?.value && normalizeDate(a.value, q.includeYear) === q.correctValue;
      return result(q, ok ? points : 0, points);
    }
    case 'time': {
      if (q.correctValue === null) return result(q, 0, 0);
      return result(q, a?.value?.trim() === q.correctValue ? points : 0, points);
    }
    case 'gridSingle':
    case 'gridMultiple': {
      // `points` мөр бүрт; зөв хариугүй мөр автоматаар шалгагдахгүй (max-д орохгүй).
      let earned = 0;
      let max = 0;
      for (const row of q.rows) {
        const correct = q.correct[row.id] ?? [];
        if (correct.length === 0) continue;
        max += points;
        if (sameSet(a?.grid?.[row.id] ?? [], correct)) earned += points;
      }
      return result(q, earned, max);
    }
  }
}

/**
 * Quiz v2-ийн оноо (ticket 49, SPEC "Оноолох дүрэм"). Хэсэгчилсэн оноо байхгүй: олон сонголттой асуулт, checkbox grid-ийн
 * мөр "яг таг" таарсан үед л авна. Урт хариулт/файл/`manual` богино хариулт — оноо 0, `needsReview` (хариулсан бол);
 * `hybrid` — таарвал зөв, таарахгүй бол `needsReview`. Max-д гараар шалгагдах асуултын `points` ч орно.
 *
 * `visitedQuestionIds` — learner-ийн явсан замын (branching) асуултууд; үзээгүй асуулт results/max-д ОРОХГҮЙ. Өгөөгүй бол
 * бүх асуулт (замын тооцоог ticket 52 хийнэ). Үзээгүй асуултад хариулт ирсэн ч үл тооно.
 * Байхгүй асуулт, давхардал, төрөлд таарахгүй хариулт → 400 `INVALID_ANSWERS`.
 */
export function scoreQuizV2(
  quiz: StoredQuizV2,
  answers: QuizAnswerV2[],
  visitedQuestionIds?: Iterable<string>,
): QuizScoreV2 {
  const given = indexAnswers(quiz, answers);
  const visited = visitedQuestionIds ? new Set(visitedQuestionIds) : null;
  const results = quiz.questions.filter((q) => !visited || visited.has(q.id)).map((q) => scoreQuestion(q, given.get(q.id)));
  const earned = results.reduce((sum, r) => sum + r.pointsAwarded, 0);
  const max = results.reduce((sum, r) => sum + r.maxPoints, 0);
  return {
    results,
    earned,
    max,
    scorePercent: max === 0 ? 0 : Math.floor((earned * 100) / max),
    needsReview: results.some((r) => r.needsReview),
  };
}

/** Заавал (`required`) хариулах ёстой боловч хоосон үлдсэн, үзсэн замын асуултууд (илгээх үед 52/51 шалгана). */
export function unansweredRequired(quiz: StoredQuizV2, answers: QuizAnswerV2[], visitedQuestionIds?: Iterable<string>): string[] {
  const visited = visitedQuestionIds ? new Set(visitedQuestionIds) : null;
  const given = new Map(answers.map((a) => [a.questionId, a]));
  return quiz.questions.filter((q) => q.required && (!visited || visited.has(q.id)) && !isAnswered(q, given.get(q.id))).map((q) => q.id);
}

function isAnswered(q: QuizQuestion, a: QuizAnswerV2 | undefined): boolean {
  if (!a) return false;
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return (a.optionIds?.length ?? 0) > 0;
    case 'short':
    case 'paragraph':
      return (a.text ?? '').trim().length > 0;
    case 'scale':
    case 'date':
    case 'time':
      return (a.value ?? '').trim().length > 0;
    case 'gridSingle':
    case 'gridMultiple':
      // Google Form-тай адил: заавал grid бол мөр бүрт хариулт шаардана.
      return q.rows.every((r) => (a.grid?.[r.id]?.length ?? 0) > 0);
    case 'file':
      return (a.fileKeys?.length ?? 0) > 0;
  }
}

// ---- хуучин (v1) attempt API-тай нийцэх давхарга ------------------------------------

export interface QuizScore {
  correctCount: number;
  questionCount: number;
  /** floor(авсан / max × 100) — дээш бөөрөнхийлөхгүй (сертификатын ≥70% босго) */
  scorePercent: number;
  passed: boolean;
  /** Асуултын дарааллаар, хариулаагүй бол хоосон */
  answers: QuizAnswerInput[];
}

/**
 * `POST /learning/lessons/:id/quiz-attempts` (`optionIds`-тэй хуучин хэлбэр) → v2 оноо. Ticket 51 шинэ attempt
 * (бүх төрөл, `PENDING_REVIEW`)-ийг хийх хүртэл гүүр: сонголтот асуултуудыг л хариулж болно.
 */
export function scoreQuiz(quiz: StoredQuizV2, input: QuizAnswerInput[]): QuizScore {
  const v2 = scoreQuizV2(quiz, input.map((a) => ({ questionId: a.questionId, optionIds: a.optionIds })));
  const correctCount = v2.results.filter((r) => r.maxPoints > 0 && r.pointsAwarded === r.maxPoints).length;
  const given = new Map(input.map((a) => [a.questionId, a.optionIds]));
  return {
    correctCount,
    questionCount: quiz.questions.length,
    scorePercent: v2.scorePercent,
    passed: v2.scorePercent >= quiz.settings.passPercent,
    answers: quiz.questions.map((q) => ({ questionId: q.id, optionIds: [...(given.get(q.id) ?? [])] })),
  };
}
