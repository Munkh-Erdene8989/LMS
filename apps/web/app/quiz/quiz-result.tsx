import { t } from '@/lib/i18n';
import { QuizMediaView } from './quiz-media';
import type { LearnerQuiz, QuizAnswerV2, QuizAttemptV2, QuizQuestion, QuizSettings } from './quiz-types';
import styles from './quiz.module.css';

/** Төлөв: багш шалгаж байна / оноо хараахан гараагүй (manual) / оноо харуулна. */
export function resultPhase(attempt: QuizAttemptV2, settings: QuizSettings): 'review' | 'unreleased' | 'scored' {
  if (attempt.status === 'PENDING_REVIEW') return 'review';
  if (settings.releaseMode === 'manual' && !attempt.releasedAt) return 'unreleased';
  return 'scored';
}

function optionText(q: Extract<QuizQuestion, { options: unknown[] }>, ids: string[] | undefined): string {
  return (ids ?? []).map((id) => q.options.find((o) => o.id === id)?.text ?? id).join(', ');
}

/** Learner-ийн хариултыг уншигдахуйц текст болгоно. */
export function describeAnswer(q: QuizQuestion, a: QuizAnswerV2 | undefined): string {
  if (!a) return t('quiz.noAnswer');
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return optionText(q, a.optionIds) || t('quiz.noAnswer');
    case 'short':
    case 'paragraph':
      return a.text?.trim() || t('quiz.noAnswer');
    case 'scale':
    case 'date':
    case 'time':
      return a.value === undefined || a.value === '' ? t('quiz.noAnswer') : String(a.value);
    case 'gridSingle':
    case 'gridMultiple':
      return q.rows
        .map((r) => `${r.text}: ${(a.grid?.[r.id] ?? []).map((c) => q.columns.find((x) => x.id === c)?.text ?? c).join(', ') || '—'}`)
        .join('; ');
    case 'file':
      return t('quiz.filesCount', { count: a.fileKeys?.length ?? 0 });
  }
}

/** Зөв хариу (snapshot-д байвал). Байхгүй бол null. */
export function describeCorrect(q: QuizQuestion): string | null {
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return q.correctOptionIds?.length ? optionText(q, q.correctOptionIds) : null;
    case 'short':
      return q.acceptedAnswers?.length ? q.acceptedAnswers.join(' / ') : null;
    case 'scale':
      return q.correctValue == null ? null : String(q.correctValue);
    case 'date':
    case 'time':
      return q.correctValue ?? null;
    case 'gridSingle':
    case 'gridMultiple': {
      const c = q.correct;
      if (!c) return null;
      return q.rows.map((r) => `${r.text}: ${(c[r.id] ?? []).map((id) => q.columns.find((x) => x.id === id)?.text ?? id).join(', ') || '—'}`).join('; ');
    }
    default:
      return null;
  }
}

/**
 * Илгээсний дараах үр дүн. `quiz` — илгээх үеийн хуулбар (`quizSnapshot`) байвал тэр, үгүй бол одоогийн quiz.
 * Алдсан асуулт / зөв хариулт / оноо / feedback — settings-ийн дагуу. 54 (builder preview) дахин ашиглаж болно.
 */
export function QuizResultView({ attempt, quiz }: { attempt: QuizAttemptV2; quiz: LearnerQuiz }) {
  const src = attempt.quizSnapshot ?? quiz;
  const { settings } = src;
  const phase = resultPhase(attempt, settings);

  if (phase === 'review') {
    return (
      <div className={styles.result} role="status">
        <strong>{t('quiz.pendingReview')}</strong>
        <p className={styles.meta}>{t('quiz.pendingReviewHint')}</p>
      </div>
    );
  }
  if (phase === 'unreleased') {
    return (
      <div className={styles.result} role="status">
        <strong>{t('quiz.scoreSoon')}</strong>
        <p className={styles.meta}>{t('quiz.scoreSoonHint')}</p>
      </div>
    );
  }

  const passed = attempt.passed ?? (attempt.scorePercent ?? 0) >= settings.passPercent;
  const canShowCorrect = settings.showCorrect === 'always' || (settings.showCorrect === 'afterPass' && passed);
  const results = attempt.results ?? [];
  const answers = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const questions = new Map(src.questions.map((q) => [q.id, q]));
  const scored = (attempt.maxPoints ?? 0) > 0;

  const items = results
    .map((r) => ({ r, q: questions.get(r.questionId) }))
    .filter((x): x is { r: (typeof results)[number]; q: QuizQuestion } => !!x.q)
    .filter(({ r }) => canShowCorrect || (settings.showMissed && r.pointsAwarded < r.maxPoints));
  const showReview = (settings.showMissed || canShowCorrect) && items.length > 0;

  return (
    <div className={styles.result} role="status">
      {scored ? (
        <>
          <strong>
            {settings.showPoints && attempt.earnedPoints != null && attempt.maxPoints != null
              ? t('quiz.resultPoints', { percent: attempt.scorePercent ?? 0, earned: attempt.earnedPoints, max: attempt.maxPoints })
              : t('quiz.resultPercent', { percent: attempt.scorePercent ?? 0 })}
          </strong>
          <span className={passed ? styles.pass : styles.fail}>{passed ? t('quiz.passed') : t('quiz.failed')}</span>
        </>
      ) : (
        <strong>{t('quiz.unscoredDone')}</strong>
      )}
      {showReview && (
        <div className={styles.review}>
          {items.map(({ r, q }, i) => {
            const correct = canShowCorrect ? describeCorrect(q) : null;
            const state = r.needsReview ? 'pending' : r.pointsAwarded >= r.maxPoints ? 'ok' : 'bad';
            const fb = q.feedback ? (state === 'ok' ? q.feedback.correct : state === 'bad' ? q.feedback.incorrect : '') : '';
            return (
              <div key={q.id} className={styles.reviewItem} data-state={state}>
                <strong>
                  {i + 1}. {q.text}
                </strong>
                <QuizMediaView media={q.media} />
                <span>
                  {t('quiz.yourAnswer')}: {describeAnswer(q, answers.get(q.id))}
                </span>
                {correct && (
                  <span>
                    {t('quiz.correctAnswer')}: {correct}
                  </span>
                )}
                {settings.showPoints && (
                  <span className={styles.meta}>{t('quiz.pointsOf', { earned: r.pointsAwarded, max: r.maxPoints })}</span>
                )}
                {r.needsReview && <span className={styles.meta}>{t('quiz.questionPending')}</span>}
                {fb && <span className={styles.meta}>{fb}</span>}
                {r.comment && <span className={styles.meta}>{t('quiz.teacherComment')}: {r.comment}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
