import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  QUIZ_MAX_OPTIONS,
  QUIZ_MAX_QUESTIONS,
  type LessonLearningState,
  type LessonProgressView,
  type MyCourseCard,
  type MyCourseDetail,
  type QuizAttemptResult,
  type QuizInProgressView,
} from '@lms/shared';
import { z } from 'zod';
import { Auth, CurrentUser, type CurrentUserInfo } from '../auth/auth.guard';
import { ZodPipe } from '../zod-pipe';
import { LearningService } from './learning.service';
import { QuizAttemptsService } from './quiz-attempts.service';

const Uuid = new ParseUUIDPipe();

const ProgressBody = z.object({ watchedPercent: z.number().min(0).max(100).optional() }).strict();
// QuizAnswerV2. Хэлбэрийн дэлгэрэнгүй шалгалт (асуултын төрөлд таарах) service-д.
const AnswerBody = z
  .object({
    questionId: z.string().min(1).max(100),
    optionIds: z.array(z.string().min(1).max(100)).max(QUIZ_MAX_OPTIONS).optional(),
    text: z.string().max(10_000).optional(),
    value: z.union([z.number(), z.string().max(20)]).transform(String).optional(),
    grid: z.record(z.string().max(100), z.array(z.string().max(100)).max(10)).optional(),
    fileKeys: z.array(z.string().min(1).max(300)).max(10).optional(),
  })
  .strict();
const AttemptBody = z.object({ answers: z.array(AnswerBody).max(QUIZ_MAX_QUESTIONS) }).strict();

/**
 * "Миний сургалт", lesson-ы явц, quiz. Lesson-д хандах эрх `LessonAccessPolicy.open`-оор
 * (эрхгүй бол 403 `LESSON_LOCKED`, нийтэд байхгүй бол 404).
 */
@Controller('learning')
@Auth()
export class LearningController {
  constructor(
    private readonly learning: LearningService,
    private readonly quizAttempts: QuizAttemptsService,
  ) {}

  @Get('courses')
  myCourses(@CurrentUser() u: CurrentUserInfo): Promise<MyCourseCard[]> {
    return this.learning.myCourses(u.id);
  }

  @Get('courses/:id')
  myCourse(@CurrentUser() u: CurrentUserInfo, @Param('id', Uuid) id: string): Promise<MyCourseDetail> {
    return this.learning.myCourse(u.id, id);
  }

  @Get('lessons/:id')
  lesson(@CurrentUser() u: CurrentUserInfo, @Param('id', Uuid) id: string): Promise<LessonLearningState> {
    return this.learning.lessonState(u, id);
  }

  @Post('lessons/:id/progress')
  @HttpCode(200)
  progress(
    @CurrentUser() u: CurrentUserInfo,
    @Param('id', Uuid) id: string,
    @Body(new ZodPipe(ProgressBody)) b: z.infer<typeof ProgressBody>,
  ): Promise<LessonProgressView> {
    return this.learning.recordProgress(u, id, b.watchedPercent);
  }

  @Post('lessons/:id/complete')
  @HttpCode(200)
  complete(@CurrentUser() u: CurrentUserInfo, @Param('id', Uuid) id: string): Promise<LessonProgressView> {
    return this.learning.complete(u, id);
  }

  /** Хуучин нэг дор илгээх endpoint (эхлэх → хадгалах → илгээх) — web (ticket 55) шинэ урсгал руу шилжих хүртэл. */
  @Post('lessons/:id/quiz-attempts')
  submitQuiz(
    @CurrentUser() u: CurrentUserInfo,
    @Param('id', Uuid) id: string,
    @Body(new ZodPipe(AttemptBody)) b: z.infer<typeof AttemptBody>,
  ): Promise<QuizAttemptResult> {
    return this.quizAttempts.submitAll(u, id, b.answers);
  }

  /** Эхлэх, эсвэл байгаа IN_PROGRESS оролдлогыг буцаах. */
  @Post('lessons/:id/quiz/attempts')
  startQuizAttempt(@CurrentUser() u: CurrentUserInfo, @Param('id', Uuid) id: string): Promise<QuizInProgressView> {
    return this.quizAttempts.start(u, id);
  }

  /** Autosave: хариултуудыг бүтнээр нь солино. */
  @Patch('lessons/:id/quiz/attempts/:attemptId')
  saveQuizAttempt(
    @CurrentUser() u: CurrentUserInfo,
    @Param('id', Uuid) id: string,
    @Param('attemptId', Uuid) attemptId: string,
    @Body(new ZodPipe(AttemptBody)) b: z.infer<typeof AttemptBody>,
  ): Promise<QuizInProgressView> {
    return this.quizAttempts.save(u, id, attemptId, b.answers);
  }

  @Post('lessons/:id/quiz/attempts/:attemptId/submit')
  submitQuizAttempt(
    @CurrentUser() u: CurrentUserInfo,
    @Param('id', Uuid) id: string,
    @Param('attemptId', Uuid) attemptId: string,
  ): Promise<QuizAttemptResult> {
    return this.quizAttempts.submit(u, id, attemptId);
  }
}
