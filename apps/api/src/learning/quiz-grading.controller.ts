import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  QUIZ_GRADE_COMMENT_MAX,
  type QuizRescoreResult,
  type QuizReviewAttemptView,
  type QuizReviewQueue,
} from '@lms/shared';
import { z } from 'zod';
import { Auth, CurrentUser, type CurrentUserInfo } from '../auth/auth.guard';
import { ZodPipe } from '../zod-pipe';
import { QuizGradingService } from './quiz-grading.service';

const Uuid = new ParseUUIDPipe();

const QueueQuery = z.object({
  courseId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
const GradeBody = z
  .object({
    grades: z
      .array(
        z
          .object({
            questionId: z.string().min(1).max(100),
            points: z.number().int().min(0).max(100_000),
            comment: z.string().max(QUIZ_GRADE_COMMENT_MAX).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

/**
 * Багш/админий quiz шалгах (ticket 51). Эрхийг сервис `staffRole`-оор шалгана (курсийн эзэн багш — private курсэд
 * house teacher — болон админ); бусдад 404.
 */
@Controller('teacher')
@Auth('TEACHER', 'ADMIN')
export class QuizGradingController {
  constructor(private readonly grading: QuizGradingService) {}

  @Get('quiz-reviews')
  queue(@CurrentUser() u: CurrentUserInfo, @Query(new ZodPipe(QueueQuery)) q: z.infer<typeof QueueQuery>): Promise<QuizReviewQueue> {
    return this.grading.queue(u, q);
  }

  @Get('quiz-reviews/:attemptId')
  detail(@CurrentUser() u: CurrentUserInfo, @Param('attemptId', Uuid) id: string): Promise<QuizReviewAttemptView> {
    return this.grading.detail(u, id);
  }

  @Post('quiz-reviews/:attemptId/grade')
  @HttpCode(200)
  grade(
    @CurrentUser() u: CurrentUserInfo,
    @Param('attemptId', Uuid) id: string,
    @Body(new ZodPipe(GradeBody)) b: z.infer<typeof GradeBody>,
  ): Promise<QuizReviewAttemptView> {
    return this.grading.grade(u, id, b);
  }

  @Post('quiz-reviews/:attemptId/release')
  @HttpCode(200)
  release(@CurrentUser() u: CurrentUserInfo, @Param('attemptId', Uuid) id: string): Promise<QuizReviewAttemptView> {
    return this.grading.release(u, id);
  }

  @Post('lessons/:lessonId/quiz/release')
  @HttpCode(200)
  releaseAll(@CurrentUser() u: CurrentUserInfo, @Param('lessonId', Uuid) id: string): Promise<{ releasedCount: number }> {
    return this.grading.releaseAll(u, id);
  }

  @Post('lessons/:lessonId/quiz/rescore')
  @HttpCode(200)
  rescore(@CurrentUser() u: CurrentUserInfo, @Param('lessonId', Uuid) id: string): Promise<QuizRescoreResult> {
    return this.grading.rescore(u, id);
  }
}
