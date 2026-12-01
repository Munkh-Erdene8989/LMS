/**
 * Quiz v2 (Google Form хэлбэр) — SPEC "Quiz v2" хэсгийн төрлүүд.
 *
 * АНХААР: Энэ файл ticket 49-ийн эзэмшил. Ticket 50 (attempts) зөвхөн хэрэгтэй төрөл + `scoreQuizV2`-ийг
 * SPEC-ийн нэрээр хамгийн бага хэмжээгээр STUB хийсэн — merge-д 49-ийн хувилбар давамгайлна
 * (`scoreQuizV2`-ийн гарын үсэг / `QuizScoreV2` өөр байвал `quiz-attempts.service.ts`-ийг тааруулна).
 */

export type QuizMedia = { kind: 'image'; fileKey: string } | { kind: 'youtube'; videoId: string };

export type QuizSectionNext = { kind: 'next' } | { kind: 'section'; sectionId: string } | { kind: 'submit' };

export interface QuizSection {
  id: string;
  title: string;
  description: string;
  media: QuizMedia | null;
  next: QuizSectionNext;
}

export interface QuizSettings {
  passPercent: number;
  maxAttempts: number | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  releaseMode: 'immediate' | 'manual';
  showMissed: boolean;
  showCorrect: 'never' | 'afterPass' | 'always';
  showPoints: boolean;
}

interface QuestionBase {
  id: string;
  sectionId: string;
  text: string;
  description: string;
  required: boolean;
  points: number;
  media: QuizMedia | null;
  feedback: { correct: string; incorrect: string };
}

export type QuizQuestion = QuestionBase &
  (
    | {
        type: 'single' | 'dropdown';
        options: { id: string; text: string; media: QuizMedia | null; goToSectionId: string | null | 'submit' }[];
        correctOptionIds: string[];
      }
    | { type: 'multiple'; options: { id: string; text: string; media: QuizMedia | null }[]; correctOptionIds: string[] }
    | { type: 'short'; acceptedAnswers: string[]; numericTolerance: number | null; gradingMode: 'auto' | 'hybrid' | 'manual' }
    | { type: 'paragraph'; maxLength: number }
    | { type: 'scale'; min: 0 | 1; max: number; minLabel: string; maxLabel: string; correctValue: number | null }
    | {
        type: 'gridSingle' | 'gridMultiple';
        rows: { id: string; text: string }[];
        columns: { id: string; text: string }[];
        correct: Record<string, string[]>;
      }
    | { type: 'date'; includeYear: boolean; correctValue: string | null }
    | { type: 'time'; correctValue: string | null }
    | { type: 'file'; maxFiles: number; allowedMime: string[]; maxBytes: number }
  );

/** `lessons.content` (QUIZ lesson) */
export interface StoredQuizV2 {
  version: 2;
  settings: QuizSettings;
  sections: QuizSection[];
  questions: QuizQuestion[];
}

export interface QuizAnswerV2 {
  questionId: string;
  optionIds?: string[];
  text?: string;
  value?: number | string;
  grid?: Record<string, string[]>;
  fileKeys?: string[];
}

/** Асуулт бүрийн үр дүн (`quiz_attempts.results`) */
export interface QuizQuestionResult {
  questionId: string;
  pointsAwarded: number;
  maxPoints: number;
  needsReview: boolean;
  comment: string;
}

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

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

function shortMatches(q: Extract<QuizQuestion, { type: 'short' }>, text: string): boolean {
  const given = norm(text);
  if (!given) return false;
  const x = Number(given);
  for (const accepted of q.acceptedAnswers) {
    if (norm(accepted) === given) return true;
    const a = Number(norm(accepted));
    if (q.numericTolerance !== null && Number.isFinite(x) && Number.isFinite(a) && Math.abs(x - a) <= q.numericTolerance) return true;
  }
  return false;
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
      return done(sameSet(answer?.optionIds ?? [], q.correctOptionIds) ? P : 0, P);
    case 'short': {
      const text = answer?.text ?? '';
      const answered = norm(text) !== '';
      if (q.gradingMode === 'manual') return done(0, P, answered);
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
    case 'time':
      return q.correctValue === null ? done(0, 0) : done(answer?.value === q.correctValue ? P : 0, P);
    case 'gridSingle':
    case 'gridMultiple': {
      let awarded = 0;
      for (const row of q.rows) if (sameSet(answer?.grid?.[row.id] ?? [], q.correct[row.id] ?? [])) awarded += P;
      return done(awarded, P * q.rows.length);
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

/** STUB (ticket 49 давамгайлна): learner-ийн үзсэн замын `points > 0` асуултуудаар оноолно. */
export function scoreQuizV2(quiz: StoredQuizV2, answers: QuizAnswerV2[]): QuizScoreV2 {
  const byId = new Map(answers.map((a) => [a.questionId, a]));
  const results = quizVisitedQuestions(quiz, answers).map((q) => scoreQuestion(q, byId.get(q.id)));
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
