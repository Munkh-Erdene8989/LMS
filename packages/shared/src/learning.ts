/** Суралцах: "Миний сургалт", lesson-ы явц, quiz (ticket 12). */

import type { LessonType } from './catalog';
import type { QuizAnswerV2, QuizQuestionResult, QuizViewV2, StoredQuizV2 } from './quiz';

/** Видеог энэ хувиас дээш үзвэл lesson дууссанд тооцно. */
export const VIDEO_COMPLETE_PERCENT = 90;

export interface LessonProgressView {
  lessonId: string;
  completed: boolean;
  completedAt: string | null;
  /** VIDEO: хамгийн их үзсэн хувь (0–100) */
  watchedPercent: number;
  /** QUIZ: хамгийн өндөр оноо (0–100 %); оролдоогүй бол null */
  bestScorePercent: number | null;
  lastViewedAt: string | null;
}

/** `POST /learning/lessons/:id/progress` — lesson нээсэн / видео үзсэн хувь (ticket 10-ын player илгээнэ). */
export interface LessonProgressInput {
  watchedPercent?: number;
}

/** Курсийн явц — зөвхөн эзэмшиж буй, архивлаагүй lesson-уудаар. */
export interface CourseProgressSummary {
  ownedLessonCount: number;
  completedLessonCount: number;
  /** floor(completed / owned × 100) */
  progressPercent: number;
  /** "Үргэлжлүүлэх" — сүүлд нээсэн дуусаагүй lesson, үгүй бол дараалал дахь эхний дуусаагүй lesson */
  continueLessonId: string | null;
  lastViewedAt: string | null;
}

/** `GET /learning/courses` — "Миний сургалт"-ын карт */
export interface MyCourseCard extends CourseProgressSummary {
  id: string;
  title: string;
  coverUrl: string | null;
  teacher: { id: string; name: string };
  ownsCourse: boolean;
  /** Байгууллагын эрхээр үзэж буй (эсвэл эрх нь дууссан) курсийн байгууллага(ууд); эзэмшсэн курст хоосон */
  organizations: { id: string; name: string }[];
  /** PRIVATE (байгууллагын хаалттай) курс — худалдан авах, үнэ, review, community харагдахгүй */
  isPrivate: boolean;
  /** Байгууллагын эрх дууссан (хасагдсан / байгууллага идэвхгүй, гэрээ дууссан / grant цуцлагдсан): явц харагдана, контент нээгдэхгүй */
  locked: boolean;
  /** Курсийн нийт (идэвхтэй) lesson */
  lessonCount: number;
}

export interface MyCourseLesson {
  id: string;
  title: string;
  type: LessonType;
  priceCredits: number;
  isFreePreview: boolean;
  /** Архивласан lesson (зөвхөн эзэмшигчид харагдана, явцын хувьд тооцогдохгүй) */
  archived: boolean;
  owned: boolean;
  progress: LessonProgressView | null;
}

/** `GET /learning/courses/:id` */
export interface MyCourseDetail extends CourseProgressSummary {
  id: string;
  title: string;
  coverUrl: string | null;
  teacher: { id: string; name: string };
  ownsCourse: boolean;
  /** Байгууллагын эрхээр үзэж буй (эсвэл эрх нь дууссан) курсийн байгууллага(ууд); эзэмшсэн курст хоосон */
  organizations: { id: string; name: string }[];
  /** PRIVATE (байгууллагын хаалттай) курс — худалдан авах, үнэ, review, community харагдахгүй */
  isPrivate: boolean;
  /** Байгууллагын эрх дууссан (хасагдсан / байгууллага идэвхгүй, гэрээ дууссан / grant цуцлагдсан): явц харагдана, контент нээгдэхгүй */
  locked: boolean;
  sections: { id: string; title: string; lessons: MyCourseLesson[] }[];
}

export interface QuizAnswerInput {
  questionId: string;
  optionIds: string[];
}

/** `POST /learning/lessons/:id/quiz-attempts` */
export interface QuizAttemptInput {
  answers: QuizAnswerInput[];
}

export type QuizAttemptStatus = 'IN_PROGRESS' | 'PENDING_REVIEW' | 'GRADED';

export interface QuizAttemptView {
  id: string;
  status: QuizAttemptStatus;
  /** Бүтэн оноо авсан асуултын тоо (хуучин талбар; PENDING_REVIEW үед түр утга) */
  correctCount: number;
  /** Learner-ийн үзсэн замын асуултын тоо */
  questionCount: number;
  /** floor(earned / max × 100). PENDING_REVIEW үед түр утга (`passed` = false) */
  scorePercent: number;
  passed: boolean;
  earnedPoints: number | null;
  maxPoints: number | null;
  createdAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  /** `releaseMode: manual` үед null — оноо learner-т нээгдээгүй */
  releasedAt: string | null;
  /** Learner-т: өөрийн илгээсэн хариултууд */
  answers?: QuizAnswerV2[];
  /** Learner-т: оноо нээгдсэн ба settings (showMissed/showPoints/showCorrect) зөвшөөрсөн үед л */
  results?: QuizQuestionResult[] | null;
  /** Learner-т: илгээх үеийн quiz. Зөв хариу харуулах эрхтэй үед бүтэн, үгүй бол түлхүүргүй view */
  quizSnapshot?: StoredQuizV2 | QuizViewV2 | null;
}

/** `PATCH /learning/lessons/:id/quiz/attempts/:attemptId` — бүх хариултыг бүтнээр нь солино (autosave) */
export interface QuizAttemptSaveInput {
  answers: QuizAnswerV2[];
}

export interface QuizAttemptOrder {
  questionIds: string[];
  optionIds: Record<string, string[]>;
}

/** Эхэлсэн (IN_PROGRESS) оролдлого: хариулт + холисон дараалал */
export interface QuizInProgressView {
  id: string;
  answers: QuizAnswerV2[];
  /** `shuffleQuestions` / `shuffleOptions` үед хадгалсан дараалал, үгүй бол null */
  order: QuizAttemptOrder | null;
  startedAt: string;
}

export interface QuizState {
  passPercent: number;
  questionCount: number;
  /** GRADED оролдлогуудын хамгийн өндөр оноо */
  bestScorePercent: number | null;
  passed: boolean;
  maxAttempts: number | null;
  /** Илгээсэн (IN_PROGRESS биш) оролдлогын тоо */
  submittedCount: number;
  /** Илгээсэн оролдлогууд, шинэ нь эхэндээ */
  attempts: QuizAttemptView[];
  inProgress: QuizInProgressView | null;
  /** Хурдны хязгаарт хүрсэн бол дараагийн оролдлого хийж болох цаг (ISO), үгүй бол null */
  nextAttemptAt: string | null;
}

/**
 * Quiz оролдлогын хурдны хязгаар (хэрэглэгч × lesson): зөвхөн нийт оноо буцаадаг ч олон оролдлогоор
 * нэг сонголттой асуултын хариуг тааж болохоос сэргийлнэ. Багш, админд хамаарахгүй.
 */
export const QUIZ_ATTEMPT_COOLDOWN_SECONDS = 30;
/** Гулсах 24 цагийн цонхонд хийх дээд оролдлого */
export const QUIZ_ATTEMPTS_PER_DAY = 10;
const QUIZ_WINDOW_MS = 24 * 60 * 60_000;

/**
 * Дараагийн оролдлого хийж болох цаг; одоо болох бол null.
 * `recent` — тухайн хэрэглэгч × lesson-ы оролдлогын цагууд, шинэ нь эхэндээ (дор хаяж `QUIZ_ATTEMPTS_PER_DAY` ширхэг).
 */
export function quizNextAttemptAt(recent: Date[], now: Date = new Date()): Date | null {
  let next = 0;
  const last = recent[0];
  if (last) next = last.getTime() + QUIZ_ATTEMPT_COOLDOWN_SECONDS * 1000;
  const oldestInLimit = recent[QUIZ_ATTEMPTS_PER_DAY - 1];
  if (oldestInLimit) next = Math.max(next, oldestInLimit.getTime() + QUIZ_WINDOW_MS);
  return next > now.getTime() ? new Date(next) : null;
}

/** `GET /learning/lessons/:id` */
export interface LessonLearningState {
  progress: LessonProgressView;
  /** QUIZ lesson-д л */
  quiz: QuizState | null;
  /** ASSIGNMENT lesson-д л */
  assignment: AssignmentState | null;
}

export interface QuizAttemptResult {
  attempt: QuizAttemptView;
  progress: LessonProgressView;
  quiz: QuizState;
}

// ---- Даалгавар (ticket 13) ----------------------------------------------------

/** Илгээх файлын дээд хэмжээ. */
export const ASSIGNMENT_FILE_MAX_BYTES = 50 * 1024 * 1024;
export const ASSIGNMENT_TEXT_MAX = 20_000;
export const ASSIGNMENT_COMMENT_MAX = 5_000;

/**
 * Сертификатын нөхцөлд (ticket 15) ТООЦОХГҮЙ lesson-ы төрлүүд: "бүх lesson дууссан" шалгалтаас хасна.
 * Даалгаврын оноо `lesson_progress.best_score_percent`-д хэзээ ч бичигдэхгүй (quiz-ийн дунджид орохгүй).
 */
export const CERTIFICATE_EXCLUDED_LESSON_TYPES: readonly LessonType[] = ['ASSIGNMENT'];

export interface SubmissionFileView {
  name: string;
  size: number;
  contentType: string;
}

export interface SubmissionReviewView {
  score: number;
  maxScore: number;
  comment: string | null;
  reviewedAt: string;
}

export interface SubmissionView {
  id: string;
  text: string | null;
  file: SubmissionFileView | null;
  submittedAt: string;
  /** null = шалгагдаагүй */
  review: SubmissionReviewView | null;
}

/** `GET /learning/lessons/:id` → `assignment` (ASSIGNMENT lesson-д л) */
export interface AssignmentState {
  maxScore: number;
  /** Зөвхөн эзэмшигч илгээнэ (free preview, багш, админ — үгүй) */
  canSubmit: boolean;
  /** Шинэ нь эхэндээ; эхнийх нь одоогийн (хамгийн сүүлийн) илгээлт */
  submissions: SubmissionView[];
}

/** `POST /learning/lessons/:id/assignment/upload` */
export interface AssignmentUploadInput {
  fileName: string;
  size: number;
}

/** `POST /learning/lessons/:id/assignment/submissions` — текст, файл хоёрын дор хаяж нэг. */
export interface AssignmentSubmitInput {
  text?: string;
  file?: { key: string; name: string };
}

/** `GET /learning/assignment-submissions/:id/file` — богино хугацаатай signed URL */
export interface SubmissionFileUrl {
  url: string;
  expiresInSeconds: number;
}

export type AssignmentInboxStatus = 'UNREVIEWED' | 'REVIEWED';

/** `GET /teacher/assignments?status=&courseId=&before=` — суралцагч × даалгавар бүрийн хамгийн сүүлийн илгээлт */
export interface AssignmentInboxItem extends SubmissionView {
  learner: { id: string; name: string | null };
  lesson: { id: string; title: string; maxScore: number };
  course: { id: string; title: string };
  /** Энэ суралцагч энэ даалгаварт хэд дэх удаагаа илгээсэн */
  attempt: number;
  /** Өмнөх илгээлтийн үнэлгээ (дахин илгээсэн бол) */
  previousReview: SubmissionReviewView | null;
}

export interface AssignmentInboxPage {
  items: AssignmentInboxItem[];
  nextCursor: string | null;
  unreviewedCount: number;
}

/** `POST /teacher/assignments/:submissionId/review` */
export interface AssignmentReviewInput {
  score: number;
  comment?: string;
}
