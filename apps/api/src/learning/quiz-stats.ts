import type { Db } from '../purchases/entitlements';

/**
 * Quiz v2 (ticket 56): сертификат, байгууллагын тайлан, багшийн хураангуйн нийтлэг оролдлогын тооцоо.
 * Дүрэм (SPEC "Quiz v2"): хамгийн өндөр оноо зөвхөн `GRADED` оролдлогоос; max = 0 quiz дунджид орохгүй;
 * `GRADED`-гүй, гэхдээ `PENDING_REVIEW` оролдлоготой quiz → сертификат хүлээгдэнэ.
 */

export type QuizAttemptStatusName = 'IN_PROGRESS' | 'PENDING_REVIEW' | 'GRADED';

export interface AttemptStatRow {
  userId: string;
  lessonId: string;
  status: QuizAttemptStatusName;
  scorePercent: number;
  /** Ticket 50-ын `maxPoints`. null (хуучин оролдлого) = оноотой quiz гэж тооцно */
  maxPoints: number | null;
}

/** Нэг суралцагч × нэг quiz lesson-ий нэгтгэл */
export interface QuizLessonStat {
  /** `GRADED`, max > 0 оролдлогуудын хамгийн өндөр `scorePercent`; байхгүй бол null */
  bestScorePercent: number | null;
  /** `GRADED` оролдлого байгаа ч бүгд max = 0 (оноогүй quiz) */
  unscored: boolean;
  /** `PENDING_REVIEW` оролдлогын тоо */
  pendingAttempts: number;
}

export const EMPTY_QUIZ_STAT: QuizLessonStat = { bestScorePercent: null, unscored: false, pendingAttempts: 0 };

/** `GRADED`-гүй, гэхдээ шалгагдахыг хүлээж буй quiz — сертификат хүлээгдэнэ. */
export function isAwaitingReview(s: QuizLessonStat): boolean {
  return s.bestScorePercent === null && !s.unscored && s.pendingAttempts > 0;
}

export function statKey(userId: string, lessonId: string): string {
  return `${userId}:${lessonId}`;
}

export function aggregateAttempts(rows: AttemptStatRow[]): Map<string, QuizLessonStat> {
  const out = new Map<string, QuizLessonStat>();
  for (const r of rows) {
    const key = statKey(r.userId, r.lessonId);
    const s = out.get(key) ?? { ...EMPTY_QUIZ_STAT };
    if (r.status === 'PENDING_REVIEW') s.pendingAttempts++;
    else if (r.status === 'GRADED') {
      if (r.maxPoints === 0) s.unscored = s.bestScorePercent === null;
      else {
        s.bestScorePercent = Math.max(s.bestScorePercent ?? 0, r.scorePercent);
        s.unscored = false;
      }
    }
    out.set(key, s);
  }
  return out;
}

/**
 * Quiz бүрийн хамгийн өндөр `GRADED` онооны энгийн дундаж (floor).
 * Оноогүй (max = 0) ба шалгагдахыг хүлээж буй quiz орохгүй; оролдлого огт байхгүй quiz 0-ээр орно.
 * Тооцох quiz байхгүй бол null.
 */
export function quizAverage(stats: QuizLessonStat[]): number | null {
  const counted = stats.filter((s) => !s.unscored && !isAwaitingReview(s));
  if (counted.length === 0) return null;
  return Math.floor(counted.reduce((sum, s) => sum + (s.bestScorePercent ?? 0), 0) / counted.length);
}

/**
 * Prisma-ийн `QuizAttempt` дээр ticket 50-аар `status`/`maxPoints` нэмэгдэнэ. Тэр schema-г энэ ticket өөрчлөхгүй тул
 * delegate-ыг нарийн интерфейсээр уншина (ticket 50 merge болсны дараа шууд төрөлтэй болгож болно).
 */
interface AttemptDelegate {
  findMany(args: unknown): Promise<AttemptStatRow[]>;
}

/** Олон суралцагч × олон quiz-ийн нэгтгэлийг ГАНЦ query-ээр. */
export async function loadQuizStats(db: Db, userIds: string[], lessonIds: string[]): Promise<Map<string, QuizLessonStat>> {
  if (userIds.length === 0 || lessonIds.length === 0) return new Map();
  const delegate = db.quizAttempt as unknown as AttemptDelegate;
  const rows = await delegate.findMany({
    where: { userId: { in: userIds }, lessonId: { in: lessonIds }, status: { in: ['PENDING_REVIEW', 'GRADED'] } },
    select: { userId: true, lessonId: true, status: true, scorePercent: true, maxPoints: true },
  });
  return aggregateAttempts(rows);
}
