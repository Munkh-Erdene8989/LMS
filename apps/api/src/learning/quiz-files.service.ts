import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  QUIZ_FILE_DEFAULT_BYTES,
  QUIZ_FILE_MAX_BYTES,
  QUIZ_FILE_MAX_FILES,
  QUIZ_IMAGE_URL_TTL_SECONDS,
  mimeAllowed,
  quizAnswerKeyPrefix,
  quizImageKeyPrefix,
  type QuizFileLimits,
  type UploadTicket,
} from '@lms/shared';
import { STORAGE, type StorageAdapter } from '../adapters/storage';
import { ApiError } from '../auth/errors';
import { LessonAccessPolicy, staffRole, type LessonViewer } from '../catalog/lesson-access';
import { PrismaService } from '../prisma/prisma.service';
import { extension } from './assignments.service';
import { LearningErrors as E } from './errors';

/** Хариултын файлын signed татах URL-ийн хугацаа. */
export const QUIZ_ANSWER_FILE_URL_TTL = 10 * 60;

export type QuizAttemptStatus = 'IN_PROGRESS' | 'PENDING_REVIEW' | 'GRADED';

export interface QuizAttemptRef {
  id: string;
  userId: string;
  lessonId: string;
  courseId: string;
  status: QuizAttemptStatus;
  /** Асуултын эх сурвалж: `quizSnapshot` (илгээсэн бол) эсвэл lesson-ы одоогийн v2 контент. */
  quiz: unknown;
}

/**
 * Attempt хайх, шалгагчийн эрх. Тестэд fake-ээр сольж болохоор port хэлбэртэй.
 * `canReview`: курсийн эзэн багш (private курсэд house teacher нь эзэн) болон админ — 51-ийн дүрэмтэй адил.
 */
export interface QuizAttemptPort {
  find(attemptId: string): Promise<QuizAttemptRef | null>;
  canReview(viewer: LessonViewer, attempt: QuizAttemptRef): Promise<boolean>;
}
export const QUIZ_ATTEMPT_PORT = Symbol('QUIZ_ATTEMPT_PORT');

@Injectable()
export class PrismaQuizAttemptPort implements QuizAttemptPort {
  constructor(private readonly prisma: PrismaService) {}

  async find(attemptId: string): Promise<QuizAttemptRef | null> {
    const a = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        userId: true,
        lessonId: true,
        courseId: true,
        status: true,
        quizSnapshot: true,
        lesson: { select: { content: true } },
      },
    });
    if (!a) return null;
    return {
      id: a.id,
      userId: a.userId,
      lessonId: a.lessonId,
      courseId: a.courseId,
      status: a.status,
      quiz: a.quizSnapshot ?? a.lesson.content,
    };
  }

  async canReview(viewer: LessonViewer, attempt: QuizAttemptRef): Promise<boolean> {
    const course = await this.prisma.course.findUnique({ where: { id: attempt.courseId }, select: { teacherId: true } });
    return !!course && staffRole(viewer, course.teacherId) !== null;
  }
}

interface RawFileQuestion {
  id?: unknown;
  type?: unknown;
  maxFiles?: unknown;
  allowedMime?: unknown;
  maxBytes?: unknown;
}

/** Quiz v2 контентоос `type: 'file'` асуултыг (SPEC-ийн хэлбэр) олж хязгаарлалтыг нь гаргана. */
export function fileQuestionLimits(quiz: unknown, questionId: string): QuizFileLimits | null {
  const questions = (quiz as { questions?: RawFileQuestion[] } | null)?.questions;
  const q = Array.isArray(questions) ? questions.find((x) => x?.id === questionId && x.type === 'file') : undefined;
  if (!q) return null;
  const maxFiles = Number.isInteger(q.maxFiles) ? Math.min(Math.max(q.maxFiles as number, 1), QUIZ_FILE_MAX_FILES) : 1;
  const maxBytes =
    typeof q.maxBytes === 'number' && q.maxBytes > 0 ? Math.min(q.maxBytes, QUIZ_FILE_MAX_BYTES) : QUIZ_FILE_DEFAULT_BYTES;
  const allowedMime = Array.isArray(q.allowedMime) ? q.allowedMime.filter((m): m is string => typeof m === 'string') : [];
  return { maxFiles, maxBytes, allowedMime };
}

const attemptNotInProgress = () =>
  new ApiError(HttpStatus.CONFLICT, 'QUIZ_ATTEMPT_NOT_IN_PROGRESS', 'Энэ оролдлого дууссан тул файл нэмэх боломжгүй.');

export interface ValidatedAnswerFile {
  fileKey: string;
  size: number;
  contentType: string;
}

/**
 * Quiz v2 (ticket 53): learner-ийн файл оруулах асуулт, quiz-ийн зураг татах URL, шалгагчийн файл татах URL.
 * Storage/MIME: assignment-ийн урсгалыг (`private` bucket, signed PUT, `info()`-оор эцсийн шалгалт) дахин ашиглана.
 */
@Injectable()
export class QuizFilesService {
  constructor(
    private readonly access: LessonAccessPolicy,
    @Inject(STORAGE) private readonly storage: StorageAdapter,
    @Inject(QUIZ_ATTEMPT_PORT) private readonly attempts: QuizAttemptPort,
  ) {}

  /** Learner: IN_PROGRESS attempt-ийн файл асуултад upload signed URL. */
  async answerUploadTicket(
    viewer: LessonViewer,
    attemptId: string,
    input: { questionId: string; fileName: string; contentType: string; size: number },
  ): Promise<UploadTicket> {
    const attempt = await this.attempts.find(attemptId);
    if (!attempt || attempt.userId !== viewer.id) throw E.submissionNotFound();
    if (attempt.status !== 'IN_PROGRESS') throw attemptNotInProgress();
    const limits = fileQuestionLimits(attempt.quiz, input.questionId);
    if (!limits) throw E.invalidAnswers();
    if (input.size > limits.maxBytes) {
      throw E.invalidUpload(`Файл ${Math.floor(limits.maxBytes / 1024 / 1024)}MB-аас ихгүй байх ёстой.`);
    }
    if (!mimeAllowed(limits.allowedMime, input.contentType)) throw E.invalidUpload('Энэ төрлийн файл зөвшөөрөгдөөгүй.');
    const key = `${quizAnswerKeyPrefix(attempt.id, input.questionId)}${randomUUID()}${extension(input.fileName)}`;
    const target = await this.storage.createUploadUrl('private', key);
    return { key, ...target };
  }

  /**
   * Хариулт хадгалах/илгээх (ticket 50) үед файл асуултын `fileKeys`-ийн эцсийн шалгалт: тоо ≤ maxFiles,
   * түлхүүр энэ attempt/асуултынх, давхардалгүй, storage-д байгаа (`info()`), MIME, хэмжээ.
   * Хэмжээ/MIME зөрчсөн файлыг storage-оос устгана.
   */
  async validateAnswerFiles(attemptId: string, questionId: string, fileKeys: string[]): Promise<ValidatedAnswerFile[]> {
    const attempt = await this.attempts.find(attemptId);
    if (!attempt) throw E.invalidAnswers();
    const limits = fileQuestionLimits(attempt.quiz, questionId);
    if (!limits) throw E.invalidAnswers();
    if (new Set(fileKeys).size !== fileKeys.length) throw E.invalidUpload('Файл давхардсан байна.');
    if (fileKeys.length > limits.maxFiles) throw E.invalidUpload(`Хамгийн ихдээ ${limits.maxFiles} файл оруулна.`);
    const prefix = quizAnswerKeyPrefix(attempt.id, questionId);
    const out: ValidatedAnswerFile[] = [];
    for (const key of fileKeys) {
      if (!key.startsWith(prefix)) throw E.invalidUpload('Файлын зам буруу.');
      const info = await this.storage.info('private', key);
      if (!info) throw E.invalidUpload('Файл upload хийгдээгүй байна.');
      const tooBig = info.size > limits.maxBytes;
      if (tooBig || !mimeAllowed(limits.allowedMime, info.contentType)) {
        await this.storage.remove('private', key);
        throw E.invalidUpload(tooBig ? 'Файл хэт том байна.' : 'Энэ төрлийн файл зөвшөөрөгдөөгүй.');
      }
      out.push({ fileKey: key, size: info.size, contentType: info.contentType });
    }
    return out;
  }

  /** Learner өөрөө, эсвэл шалгагч (51-ийн дүрэм) — хариултын файл татах signed URL. Бусдад 404. */
  async answerFileUrl(viewer: LessonViewer, attemptId: string, fileKey: string): Promise<{ url: string; expiresInSeconds: number }> {
    const attempt = await this.attempts.find(attemptId);
    if (!attempt) throw E.submissionNotFound();
    const allowed = attempt.userId === viewer.id || (await this.attempts.canReview(viewer, attempt));
    if (!allowed || !fileKey.startsWith(quizAnswerKeyPrefix(attempt.id))) throw E.submissionNotFound();
    if (!(await this.storage.info('private', fileKey))) throw E.submissionNotFound();
    return {
      url: await this.storage.signedDownloadUrl('private', fileKey, QUIZ_ANSWER_FILE_URL_TTL),
      expiresInSeconds: QUIZ_ANSWER_FILE_URL_TTL,
    };
  }

  /** Quiz-ийн зураг (`QuizMedia.image.fileKey`) → богино хугацаатай signed URL. Lesson нээгдэх эрхтэй хүнд. */
  async imageUrl(viewer: LessonViewer, lessonId: string, fileKey: string): Promise<{ url: string; expiresInSeconds: number }> {
    const { lesson } = await this.access.open(lessonId, viewer);
    if (lesson.type !== 'QUIZ') throw E.notAQuiz();
    if (!fileKey.startsWith(quizImageKeyPrefix(lesson.id))) throw E.invalidUpload('Файлын зам буруу.');
    return {
      url: await this.storage.signedDownloadUrl('private', fileKey, QUIZ_IMAGE_URL_TTL_SECONDS),
      expiresInSeconds: QUIZ_IMAGE_URL_TTL_SECONDS,
    };
  }
}
