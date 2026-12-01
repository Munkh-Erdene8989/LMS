'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { QuizReviewQueue } from '@lms/shared';
import { api, useApiFailure } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { t } from '@/lib/i18n';
import { EmptyState } from '../../ui/empty-state';
import { Skeleton } from '../../ui/skeleton';
import s from '../teacher.module.css';

/** Багш/админий quiz шалгах дараалал: `PENDING_REVIEW` оролдлогууд, хуучин нь эхэндээ. */
export default function QuizReviewQueuePage() {
  const fail = useApiFailure();
  const [queue, setQueue] = useState<QuizReviewQueue | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<QuizReviewQueue>('/teacher/quiz-reviews')
      .then((r) => setQueue(r.data))
      .catch((err) => {
        const msg = fail(err);
        if (msg) setError(msg);
      });
  }, [fail]);

  return (
    <div className={s.page}>
      <h1 className={s.title}>{t('quizReview.title')}</h1>
      {queue && <p className="muted">{t('quizReview.pendingCount', { count: queue.pendingCount })}</p>}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!queue && !error && (
        <div className={s.stack} aria-busy="true" aria-label={t('ui.loading')}>
          <Skeleton height={96} radius={22} />
          <Skeleton height={96} radius={22} />
        </div>
      )}
      {queue?.items.length === 0 && (
        <div className="card">
          <EmptyState title={t('quizReview.empty')} />
        </div>
      )}
      <div className={s.stack}>
        {queue?.items.map((i) => (
          <section key={i.attemptId} className={`card ${s.card}`}>
            <div className={s.rowBetween}>
              <strong>{i.learner.name ?? t('quizReview.unnamed')}</strong>
              <small className="muted">{t('quizReview.submittedAt', { date: formatDate(i.submittedAt) })}</small>
            </div>
            <small className="muted">
              {i.course.title} · {i.lesson.title} · {t('quizReview.pendingQuestions', { count: i.pendingQuestionCount })}
            </small>
            <Link className="btn" href={`/teacher/quiz-reviews/${i.attemptId}`}>
              {t('quizReview.open')}
            </Link>
          </section>
        ))}
      </div>
    </div>
  );
}
