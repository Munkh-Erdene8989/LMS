import type { QuizAnswerV2, QuizQuestionResult } from './quiz';

/** Quiz гараар шалгах (ticket 51): багш/админий дараалал, оролдлогын дэлгэрэнгүй, оноо өгөх, дахин оноолох. */

export const QUIZ_GRADE_COMMENT_MAX = 2000;
export const QUIZ_REVIEW_QUEUE_MAX = 100;
/** Файл хариултын signed URL хэр удаан хүчинтэй (секунд). */
export const QUIZ_FILE_URL_TTL_SECONDS = 10 * 60;

export interface QuizReviewQueueItem {
  attemptId: string;
  learner: { id: string; name: string | null };
  lesson: { id: string; title: string };
  course: { id: string; title: string };
  submittedAt: string;
  /** Шалгагдаагүй (`needsReview`) асуултын тоо */
  pendingQuestionCount: number;
}

/** `GET /teacher/quiz-reviews` — `PENDING_REVIEW` оролдлогууд (хуучин нь эхэндээ). `pendingCount` — цэсний badge. */
export interface QuizReviewQueue {
  items: QuizReviewQueueItem[];
  pendingCount: number;
}

export interface QuizGradeEventView {
  id: string;
  questionId: string;
  actor: { id: string; name: string | null };
  fromPoints: number | null;
  toPoints: number;
  comment: string | null;
  createdAt: string;
}

export interface QuizReviewQuestionView {
  id: string;
  type: string;
  text: string;
  /** Асуултын нэг нэгжийн оноо */
  points: number;
  /** Grid-д points × мөрийн тоо */
  maxPoints: number;
  answer: QuizAnswerV2 | null;
  /** Шалгагчид харуулах эх түлхүүр (хадгалсан snapshot-оос) */
  key: { correctOptionIds?: string[]; acceptedAnswers?: string[]; correctValue?: string | number | null; correct?: Record<string, string[]> };
  result: QuizQuestionResult;
  /** Файл хариултын signed URL-ууд */
  files: { key: string; url: string; expiresInSeconds: number }[];
}

export interface QuizReviewAttemptView {
  attemptId: string;
  status: 'PENDING_REVIEW' | 'GRADED';
  learner: { id: string; name: string | null };
  lesson: { id: string; title: string };
  course: { id: string; title: string };
  releaseMode: 'immediate' | 'manual';
  submittedAt: string | null;
  gradedAt: string | null;
  releasedAt: string | null;
  earnedPoints: number;
  maxPoints: number;
  scorePercent: number;
  passed: boolean;
  questions: QuizReviewQuestionView[];
  events: QuizGradeEventView[];
}

/** `POST /teacher/quiz-reviews/:attemptId/grade` */
export interface QuizGradeInput {
  grades: { questionId: string; points: number; comment?: string }[];
}

/** `POST /teacher/lessons/:id/quiz/rescore` */
export interface QuizRescoreResult {
  rescoredCount: number;
  changedCount: number;
}
