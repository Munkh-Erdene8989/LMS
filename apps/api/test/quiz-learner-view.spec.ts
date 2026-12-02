import type { QuizAttempt } from '@lms/db';
import type { QuizSettings, StoredQuizV2 } from '@lms/shared';
import { learnerAttemptView } from '../src/learning/quiz-attempts.service';

// Learner-т буцаах оролдлого: хариулт үргэлж, үр дүн/зөв хариу зөвхөн settings зөвшөөрвөл.

const settings = (over: Partial<QuizSettings> = {}): QuizSettings => ({
  passPercent: 50,
  maxAttempts: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  releaseMode: 'immediate',
  showMissed: false,
  showCorrect: 'never',
  showPoints: false,
  ...over,
});

const quiz = (s: QuizSettings): StoredQuizV2 => ({
  version: 2,
  settings: s,
  sections: [{ id: 's1', title: '', description: '', media: null, next: { kind: 'next' } }],
  questions: [
    {
      id: 'q1',
      sectionId: 's1',
      text: 'Асуулт',
      description: '',
      required: false,
      points: 1,
      media: null,
      feedback: { correct: '', incorrect: '' },
      type: 'single',
      options: [
        { id: 'a', text: 'A', media: null, goToSectionId: null },
        { id: 'b', text: 'B', media: null, goToSectionId: null },
      ],
      correctOptionIds: ['a'],
    },
  ],
});

const row = (s: QuizSettings, over: Partial<QuizAttempt> = {}): QuizAttempt =>
  ({
    id: 'att',
    userId: 'u',
    lessonId: 'l',
    courseId: 'c',
    answers: [{ questionId: 'q1', optionIds: ['b'] }],
    correctCount: 0,
    questionCount: 1,
    scorePercent: 0,
    passPercent: 50,
    passed: false,
    createdAt: new Date(),
    status: 'GRADED',
    order: null,
    quizSnapshot: quiz(s),
    results: [{ questionId: 'q1', pointsAwarded: 0, maxPoints: 1, needsReview: false, comment: '' }],
    earnedPoints: 0,
    maxPoints: 1,
    submittedAt: new Date(),
    gradedAt: new Date(),
    releasedAt: new Date(),
    ...over,
  }) as unknown as QuizAttempt;

const keyOf = (v: ReturnType<typeof learnerAttemptView>) =>
  (v.quizSnapshot?.questions[0] as { correctOptionIds?: string[] } | undefined)?.correctOptionIds;

describe('learnerAttemptView', () => {
  it('хариулт үргэлж; showMissed/showPoints/showCorrect бүгд унтраалттай бол үр дүн, түлхүүр байхгүй', () => {
    const v = learnerAttemptView(row(settings()));
    expect(v.answers).toEqual([{ questionId: 'q1', optionIds: ['b'] }]);
    expect(v.results).toBeNull();
    expect(keyOf(v)).toBeUndefined();
  });

  it('showMissed → үр дүн гарна, зөв хариу (түлхүүр) гарахгүй', () => {
    const v = learnerAttemptView(row(settings({ showMissed: true })));
    expect(v.results).toHaveLength(1);
    expect(keyOf(v)).toBeUndefined();
  });

  it('showCorrect: always → түлхүүртэй snapshot; afterPass → зөвхөн тэнцсэн үед', () => {
    expect(keyOf(learnerAttemptView(row(settings({ showCorrect: 'always' }))))).toEqual(['a']);
    expect(keyOf(learnerAttemptView(row(settings({ showCorrect: 'afterPass' }))))).toBeUndefined();
    expect(keyOf(learnerAttemptView(row(settings({ showCorrect: 'afterPass' }), { passed: true })))).toEqual(['a']);
  });

  it('manual release нээгдээгүй эсвэл PENDING_REVIEW үед үр дүн, түлхүүр гарахгүй', () => {
    const open = settings({ showMissed: true, showCorrect: 'always' });
    const manual = learnerAttemptView(row({ ...open, releaseMode: 'manual' }, { releasedAt: null }));
    expect(manual.results).toBeNull();
    expect(keyOf(manual)).toBeUndefined();
    const pending = learnerAttemptView(row(open, { status: 'PENDING_REVIEW', gradedAt: null, releasedAt: null }));
    expect(pending.results).toBeNull();
    expect(keyOf(pending)).toBeUndefined();
  });
});
