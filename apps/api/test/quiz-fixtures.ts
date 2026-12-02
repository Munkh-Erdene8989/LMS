import type { Prisma } from '@lms/db';
import type { QuizQuestion, StoredQuizV2 } from '@lms/shared';

/** Хуучин (v1) хадгалах хэлбэр — тестийн seed-үүд энэ хэлбэрээр бичигдсэн; `legacyStoredToV2` v2 болгоно. */
export interface LegacyStoredQuiz {
  passPercent: number;
  questions: {
    id: string;
    text: string;
    multiple: boolean;
    options: { id: string; text: string }[];
    correctOptionIds: string[];
  }[];
}

export const LEGACY_SECTION_ID = '00000000-0000-4000-8000-0000000000aa';

/** v1 хадгалах хэлбэр → v2 (нэг section, single/multiple, points 1) — data migration-тай ижил дүрэм. */
export function legacyStoredToV2(quiz: LegacyStoredQuiz): Prisma.InputJsonValue {
  const questions: QuizQuestion[] = quiz.questions.map((q) => {
    const base = {
      id: q.id,
      sectionId: LEGACY_SECTION_ID,
      text: q.text,
      description: '',
      required: false,
      points: 1,
      media: null,
      feedback: { correct: '', incorrect: '' },
    };
    return q.multiple
      ? { ...base, type: 'multiple', options: q.options.map((o) => ({ ...o, media: null })), correctOptionIds: q.correctOptionIds }
      : {
          ...base,
          type: 'single',
          options: q.options.map((o) => ({ ...o, media: null, goToSectionId: null })),
          correctOptionIds: q.correctOptionIds,
        };
  });
  const v2: StoredQuizV2 = {
    version: 2,
    settings: {
      passPercent: quiz.passPercent,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      releaseMode: 'immediate',
      showMissed: false,
      showCorrect: 'never',
      showPoints: false,
    },
    sections: [{ id: LEGACY_SECTION_ID, title: '', description: '', media: null, next: { kind: 'submit' } }],
    questions,
  };
  return v2 as unknown as Prisma.InputJsonValue;
}
