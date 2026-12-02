/**
 * ТҮР ТӨРЛҮҮД. SPEC "Quiz v2 (Google Form хэлбэр)" хэсгээс яг хуулсан.
 * Ticket 49 `packages/shared/src/quiz.ts`-д эдгээрийг (zod-той) бичиж байгаа — merge хийсний дараа
 * энэ файлын төрлүүдийг `@lms/shared`-аас import хийж солино (нэр/талбар ижил).
 *
 * Learner-т очдог хувилбарт зөв хариу (`correctOptionIds`, `acceptedAnswers`, `correct`, `correctValue`,
 * feedback) байхгүй — тиймээс энд талбаруудыг optional болгосон (`LearnerQuiz`).
 */

export type QuizMedia = { kind: 'image'; fileKey: string; url?: string } | { kind: 'youtube'; videoId: string };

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

export type QuizSectionNext = { kind: 'next' } | { kind: 'section'; sectionId: string } | { kind: 'submit' };

export interface QuizSection {
  id: string;
  title: string;
  description: string;
  media: QuizMedia | null;
  next: QuizSectionNext;
}

export interface QuizQuestionBase {
  id: string;
  sectionId: string;
  text: string;
  description: string;
  required: boolean;
  points: number;
  media: QuizMedia | null;
  feedback?: { correct: string; incorrect: string };
}

export type QuizQuestion = QuizQuestionBase &
  (
    | {
        type: 'single' | 'dropdown';
        options: { id: string; text: string; media: QuizMedia | null; goToSectionId: string | null | 'submit' }[];
        correctOptionIds?: string[];
      }
    | { type: 'multiple'; options: { id: string; text: string; media: QuizMedia | null }[]; correctOptionIds?: string[] }
    | { type: 'short'; acceptedAnswers?: string[]; numericTolerance?: number | null; gradingMode?: 'auto' | 'hybrid' | 'manual' }
    | { type: 'paragraph'; maxLength: number }
    | { type: 'scale'; min: 0 | 1; max: number; minLabel: string; maxLabel: string; correctValue?: number | null }
    | {
        type: 'gridSingle' | 'gridMultiple';
        rows: { id: string; text: string }[];
        columns: { id: string; text: string }[];
        correct?: Record<string, string[]>;
      }
    | { type: 'date'; includeYear: boolean; correctValue?: string | null }
    | { type: 'time'; correctValue?: string | null }
    | { type: 'file'; maxFiles: number; allowedMime: string[]; maxBytes: number }
  );

/** Learner-т харуулах quiz (`StoredQuizV2` — зөв хариугүй). */
export interface LearnerQuiz {
  version: 2;
  settings: QuizSettings;
  sections: QuizSection[];
  questions: QuizQuestion[];
}

/** `QuizAnswerV2` */
export interface QuizAnswerV2 {
  questionId: string;
  optionIds?: string[];
  text?: string;
  value?: string | number;
  grid?: Record<string, string[]>;
  fileKeys?: string[];
}

export type QuizAttemptStatus = 'IN_PROGRESS' | 'PENDING_REVIEW' | 'GRADED';

export interface QuizQuestionResult {
  questionId: string;
  pointsAwarded: number;
  maxPoints: number;
  needsReview: boolean;
  comment: string;
}

/**
 * Attempt-ийн холисон дараалал. SPEC-д `order` гэсэн нэрээр л заасан — дотоод хэлбэр ticket 50/52-оос
 * баталгаажна. Түр таамаглал: асуултын id-ууд ба асуулт бүрийн сонголтын id-ууд.
 */
export interface QuizAttemptOrder {
  questionIds?: string[];
  optionIds?: Record<string, string[]>;
}

/** Attempt-ийн API хариу (SPEC: status/order/answers/results; үлдсэн нь ticket 50-аар баталгаажна). */
export interface QuizAttemptV2 {
  id: string;
  status: QuizAttemptStatus;
  order: QuizAttemptOrder | null;
  answers: QuizAnswerV2[];
  results: QuizQuestionResult[] | null;
  /** Илгээсэн үеийн quiz-ийн хуулбар (`quizSnapshot`); settings-ийн дагуу зөв хариу агуулж болно. */
  quizSnapshot?: (LearnerQuiz & { questions: QuizQuestion[] }) | null;
  earnedPoints?: number | null;
  maxPoints?: number | null;
  scorePercent?: number | null;
  passed?: boolean | null;
  createdAt: string;
  submittedAt: string | null;
  gradedAt?: string | null;
  /** `releaseMode: manual` үед гаргаагүй бол null */
  releasedAt?: string | null;
}

/** `GET /learning/lessons/:id` дахь `quiz` (ticket 50-аар баталгаажна). */
export interface QuizStateV2 {
  passPercent: number;
  bestScorePercent: number | null;
  attempts: QuizAttemptV2[];
}

// ---- API (ticket 50) → UI хөрвүүлэлт ----------------------------------------------
// API: илгээсэн оролдлогууд `attempts`-д, эхэлсэн (IN_PROGRESS) нь `inProgress`-д тусдаа ирнэ.

type ApiAttempt = import('@lms/shared').QuizAttemptView;
type ApiInProgress = import('@lms/shared').QuizInProgressView;
type ApiQuizState = import('@lms/shared').QuizState;

export function fromApiAttempt(a: ApiAttempt): QuizAttemptV2 {
  return {
    ...a,
    order: null,
    answers: a.answers ?? [],
    results: a.results ?? null,
    quizSnapshot: (a.quizSnapshot ?? null) as QuizAttemptV2['quizSnapshot'],
  };
}

export function fromApiInProgress(p: ApiInProgress): QuizAttemptV2 {
  return { id: p.id, status: 'IN_PROGRESS', order: p.order, answers: p.answers, results: null, createdAt: p.startedAt, submittedAt: null };
}

export function fromApiQuizState(s: ApiQuizState | null | undefined): QuizStateV2 | null {
  if (!s) return null;
  return {
    passPercent: s.passPercent,
    bestScorePercent: s.bestScorePercent,
    attempts: [...(s.inProgress ? [fromApiInProgress(s.inProgress)] : []), ...s.attempts.map(fromApiAttempt)],
  };
}
