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
      {queue && queue.items.length > 0 && <p className={s.sub}>{t('quizReview.pendingCount', { count: queue.pendingCount })}</p>}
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
      {queue && queue.items.length > 0 && (
        <div className={`card ${s.tableWrap}`}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">{t('teacherUi.reviewQueueCols')}</th>
                <th scope="col">{t('teacherUi.reviewColCourse')}</th>
                <th scope="col">{t('teacherUi.reviewColSubmitted')}</th>
                <th scope="col" className={s.num}>
                  {t('teacherUi.reviewColPending')}
                </th>
              </tr>
            </thead>
            <tbody>
              {queue.items.map((i) => (
                <tr key={i.attemptId} className={s.rowLink}>
                  <td>
                    <Link className={s.courseLink} href={`/teacher/quiz-reviews/${i.attemptId}`}>
                      {i.learner.name ?? t('quizReview.unnamed')}
                    </Link>
                  </td>
                  <td>
                    {i.lesson.title}
                    <br />
                    <small className="muted">{i.course.title}</small>
                  </td>
                  <td>{formatDate(i.submittedAt)}</td>
                  <td className={s.num}>{i.pendingQuestionCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
