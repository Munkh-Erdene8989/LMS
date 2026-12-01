import { HttpStatus, Injectable } from '@nestjs/common';
import type { Role } from '@lms/db';
import type { QuizSummary } from '@lms/shared';
import { ApiError } from '../auth/errors';
import { PrismaService } from '../prisma/prisma.service';
import { LearningErrors as E } from './errors';
import {
  average,
  median,
  questionDefs,
  summarizeQuestion,
  type SummaryAnswer,
  type SummaryAttempt,
  type SummaryResult,
} from './quiz-summary';

interface AttemptRow {
  status: 'PENDING_REVIEW' | 'GRADED';
  scorePercent: number;
  maxPoints: number | null;
  answers: unknown;
  results: unknown;
}

/** Ticket 50-ын талбарууд (`status`, `results`, `maxPoints`) Prisma төрөлд орох хүртэл нарийн интерфейсээр уншина. */
interface AttemptDelegate {
  findMany(args: unknown): Promise<AttemptRow[]>;
}

/**
 * Багшийн "Хариултууд" (ticket 56, story 98). Эрх: курсийн эзэн (нийтийн курст багш, private курст house teacher —
 * хоёулаа `course.teacherId`) эсвэл админ. Зөвхөн илгээсэн (`PENDING_REVIEW`, `GRADED`) оролдлогыг тооцно.
 */
@Injectable()
export class QuizSummaryService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: { id: string; roles: Role[] }, lessonId: string): Promise<QuizSummary> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { id: true, title: true, type: true, content: true, course: { select: { teacherId: true } } },
    });
    if (!lesson) throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Хичээл олдсонгүй.');
    if (lesson.course.teacherId !== user.id && !user.roles.includes('ADMIN')) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Танд энэ үйлдлийг хийх эрх алга.');
    }
    if (lesson.type !== 'QUIZ') throw E.notAQuiz();

    const rows = await (this.prisma.quizAttempt as unknown as AttemptDelegate).findMany({
      where: { lessonId, status: { in: ['PENDING_REVIEW', 'GRADED'] } },
      select: { status: true, scorePercent: true, maxPoints: true, answers: true, results: true },
    });
    const attempts: SummaryAttempt[] = rows.map((r) => ({
      status: r.status,
      answers: Array.isArray(r.answers) ? (r.answers as SummaryAnswer[]) : [],
      results: Array.isArray(r.results) ? (r.results as SummaryResult[]) : null,
    }));
    // Оноотой (max > 0) `GRADED` оролдлогын дундаж/медиан
    const scores = rows.filter((r) => r.status === 'GRADED' && r.maxPoints !== 0).map((r) => r.scorePercent);
    return {
      lessonId: lesson.id,
      title: lesson.title,
      submittedCount: rows.length,
      gradedCount: rows.filter((r) => r.status === 'GRADED').length,
      pendingCount: rows.filter((r) => r.status === 'PENDING_REVIEW').length,
      averagePercent: average(scores),
      medianPercent: median(scores),
      questions: questionDefs(lesson.content).map((def) => summarizeQuestion(def, attempts)),
    };
  }
}
