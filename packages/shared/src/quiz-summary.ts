/** Quiz v2 — багшийн "Хариултууд" хураангуй (ticket 56, story 98). `GET /teacher/lessons/:id/quiz/summary`. */

/** Богино хариултын давтамжийн топ хэдийг харуулах. */
export const QUIZ_SUMMARY_TOP_ANSWERS = 20;

export interface QuizSummaryOption {
  id: string;
  text: string;
  count: number;
  /** Зөв хариулт эсэх (багшид л харагдана) */
  correct: boolean;
}

export interface QuizSummaryScaleBucket {
  value: number;
  count: number;
}

export interface QuizSummaryGridRow {
  rowId: string;
  text: string;
  columns: { columnId: string; text: string; count: number }[];
}

export interface QuizQuestionSummary {
  questionId: string;
  type: string;
  text: string;
  points: number;
  /** Энэ асуултад хариулсан илгээсэн оролдлогын тоо */
  responseCount: number;
  /** Автоматаар/гараар оноологдсон хариултаас зөв хувь (floor); тооцох хариулт байхгүй бол null */
  correctPercent: number | null;
  /** Гараар шалгах хүлээгдэж буй хариултын тоо */
  pendingCount: number;
  /** single / dropdown / multiple */
  options?: QuizSummaryOption[];
  /** scale */
  scale?: QuizSummaryScaleBucket[];
  /** gridSingle / gridMultiple */
  grid?: QuizSummaryGridRow[];
  /** short — давтамжаар эрэмбэлсэн топ 20 */
  topAnswers?: { text: string; count: number }[];
}

export interface QuizSummary {
  lessonId: string;
  title: string;
  /** Илгээсэн (`PENDING_REVIEW` + `GRADED`) оролдлогын тоо */
  submittedCount: number;
  gradedCount: number;
  /** Гараар шалгах хүлээгдэж буй (`PENDING_REVIEW`) оролдлогын тоо */
  pendingCount: number;
  /** `GRADED` оролдлогын `scorePercent`-ийн дундаж / медиан (1 орны нарийвчлалтай); хоосон бол null */
  averagePercent: number | null;
  medianPercent: number | null;
  questions: QuizQuestionSummary[];
}
