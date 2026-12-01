import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { QuizSummary } from '@lms/shared';
import { Auth, CurrentUser, type CurrentUserInfo } from '../auth/auth.guard';
import { QuizSummaryService } from './quiz-summary.service';

/** `GET /teacher/lessons/:id/quiz/summary` — курсийн багш (private курст house teacher) эсвэл админ. */
@Controller('teacher')
@Auth('TEACHER', 'ADMIN')
export class QuizSummaryController {
  constructor(private readonly summaries: QuizSummaryService) {}

  @Get('lessons/:id/quiz/summary')
  summary(@CurrentUser() u: CurrentUserInfo, @Param('id', new ParseUUIDPipe()) id: string): Promise<QuizSummary> {
    return this.summaries.summary(u, id);
  }
}
