/**
 * ТҮР ТӨРӨЛ — docs/SPEC.md "Quiz v2 (Google Form хэлбэр)"-ээс яг хуулсан.
 * Ticket 49 `packages/shared/src/quiz.ts` merge болмогц энэ файлыг устгаж,
 * импортуудыг `@lms/shared` руу шилжүүлнэ (нэр/талбар ижил).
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

export const QUIZ_QUESTION_TYPES: QuizQuestionType[] = [
  'single',
  'dropdown',
  'multiple',
  'short',
  'paragraph',
  'scale',
  'gridSingle',
  'gridMultiple',
  'date',
  'time',
  'file',
];

export interface QuizQuestionBase {
  id: string;
  sectionId: string;
  type: QuizQuestionType;
  text: string;
  description: string;
  required: boolean;
  points: number;
  media: QuizMedia | null;
  feedback: { correct: string; incorrect: string };
}

export type GoToSectionId = string | null | 'submit';
export interface ChoiceOption {
  id: string;
  text: string;
  media: QuizMedia | null;
}
export interface BranchOption extends ChoiceOption {
  goToSectionId: GoToSectionId;
}
export interface GridItem {
  id: string;
  text: string;
}

export type QuizQuestion = QuizQuestionBase &
  (
    | { type: 'single' | 'dropdown'; options: BranchOption[]; correctOptionIds: string[] }
    | { type: 'multiple'; options: ChoiceOption[]; correctOptionIds: string[] }
    | { type: 'short'; acceptedAnswers: string[]; numericTolerance: number | null; gradingMode: 'auto' | 'hybrid' | 'manual' }
    | { type: 'paragraph'; maxLength: number }
    | { type: 'scale'; min: 0 | 1; max: number; minLabel: string; maxLabel: string; correctValue: number | null }
    | { type: 'gridSingle' | 'gridMultiple'; rows: GridItem[]; columns: GridItem[]; correct: Record<string, string[]> }
    | { type: 'date'; includeYear: boolean; correctValue: string | null }
    | { type: 'time'; correctValue: string | null }
    | { type: 'file'; maxFiles: number; allowedMime: string[]; maxBytes: number }
  );

export interface StoredQuizV2 {
  version: 2;
  settings: QuizSettings;
  sections: QuizSection[];
  questions: QuizQuestion[];
}

export const QUIZ_MAX_SECTIONS = 20;
export const QUIZ_MAX_ACCEPTED = 20;
export const QUIZ_MAX_GRID_ROWS = 20;
export const QUIZ_MAX_GRID_COLUMNS = 10;
export const QUIZ_MAX_PARAGRAPH = 10000;
export const QUIZ_MAX_FILE_BYTES = 50 * 1024 * 1024;
export const QUIZ_DEFAULT_FILE_BYTES = 10 * 1024 * 1024;
