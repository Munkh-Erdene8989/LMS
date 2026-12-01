import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { QUIZ_FILE_MAX_BYTES, type UploadTicket } from '@lms/shared';
import { z } from 'zod';
import { Auth, CurrentUser, type CurrentUserInfo } from '../auth/auth.guard';
import { ZodPipe } from '../zod-pipe';
import { QuizFilesService } from './quiz-files.service';

const Uuid = new ParseUUIDPipe();
const FileUpload = z
  .object({
    questionId: z.string().min(1).max(100),
    fileName: z.string().trim().min(1).max(200),
    contentType: z.string().min(1).max(150),
    size: z.number().int().min(1).max(QUIZ_FILE_MAX_BYTES),
  })
  .strict();
const KeyQuery = z.object({ fileKey: z.string().min(1).max(400) }).strict();

/** Quiz v2 (ticket 53): файл асуултын upload, шалгагчийн файл татах, quiz-ийн зураг. */
@Controller('learning')
@Auth()
export class QuizFilesController {
  constructor(private readonly files: QuizFilesService) {}

  @Post('quiz-attempts/:attemptId/file-upload')
  upload(
    @CurrentUser() u: CurrentUserInfo,
    @Param('attemptId', Uuid) attemptId: string,
    @Body(new ZodPipe(FileUpload)) b: z.infer<typeof FileUpload>,
  ): Promise<UploadTicket> {
    return this.files.answerUploadTicket(u, attemptId, b);
  }

  /** Learner өөрөө, эсвэл шалгагч багш/админ. */
  @Get('quiz-attempts/:attemptId/files/url')
  fileUrl(
    @CurrentUser() u: CurrentUserInfo,
    @Param('attemptId', Uuid) attemptId: string,
    @Query(new ZodPipe(KeyQuery)) q: z.infer<typeof KeyQuery>,
  ): Promise<{ url: string; expiresInSeconds: number }> {
    return this.files.answerFileUrl(u, attemptId, q.fileKey);
  }

  @Get('lessons/:id/quiz-media/url')
  imageUrl(
    @CurrentUser() u: CurrentUserInfo,
    @Param('id', Uuid) id: string,
    @Query(new ZodPipe(KeyQuery)) q: z.infer<typeof KeyQuery>,
  ): Promise<{ url: string; expiresInSeconds: number }> {
    return this.files.imageUrl(u, id, q.fileKey);
  }
}
