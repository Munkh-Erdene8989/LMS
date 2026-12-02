'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { QUIZ_GRADE_COMMENT_MAX, type QuizRescoreResult, type QuizReviewAttemptView, type QuizReviewQuestionView } from '@lms/shared';
import { api, errorText, useApiFailure } from '@/lib/client-api';
import { t } from '@/lib/i18n';
import { Button } from '../../../ui/button';
import { Skeleton } from '../../../ui/skeleton';
import { useToast } from '../../../ui/toast';
import s from '../../teacher.module.css';
import { useUnsavedWarning } from '../../use-unsaved';

/** Оролдлогын дэлгэрэнгүй: хариулт (урт текст, файл signed URL), асуулт бүрт оноо + тайлбар, түүх, оноо гаргах, дахин оноолох. */
export default function QuizReviewDetailPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const fail = useApiFailure();
  const { toast } = useToast();
  const [view, setView] = useState<QuizReviewAttemptView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setView((await api<QuizReviewAttemptView>(`/teacher/quiz-reviews/${attemptId}`)).data);
    } catch (err) {
      const msg = fail(err);
      if (msg) setError(msg);
    }
  }, [attemptId, fail]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!view) {
    return (
      <div className={s.page}>
        {error ? (
          <p role="alert" className={s.error}>
            {error}
          </p>
        ) : (
          <Skeleton height={240} radius={22} />
        )}
      </div>
    );
  }

  const todo = view.questions.filter((q) => q.result.needsReview).length;
  const name = (id: string) => view.questions.find((q) => q.id === id)?.text ?? id;

  return (
    <div className={s.page}>
      <Link className={s.back} href="/teacher/quiz-reviews">
        {t('teacherUi.backToReviews')}
      </Link>
      <div className={s.stack}>
        <h1 className={s.title}>{view.lesson.title}</h1>
        <p className={s.sub}>
          {view.learner.name ?? t('quizReview.unnamed')}, {view.course.title}
        </p>
      </div>
      <div className={s.reviewHead}>
        <strong>{t('quizReview.total', { earned: view.earnedPoints, max: view.maxPoints, percent: view.scorePercent })}</strong>
        <span className="badge-status">{view.status === 'GRADED' ? t('quizReview.statusGraded') : t('quizReview.statusPending')}</span>
        <span className="badge-status">{view.passed ? t('quizReview.passed') : t('quizReview.failed')}</span>
        <span className="badge-status">{view.releasedAt ? t('quizReview.released') : t('quizReview.notReleased')}</span>
      </div>
      <p className={s.sub} aria-live="polite">
        {todo > 0 ? t('teacherUi.reviewProgress', { count: todo }) : t('teacherUi.reviewAllDone')}
      </p>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.rowBetween}>
        {view.status === 'GRADED' && !view.releasedAt && (
          <Button
            loading={busy}
            onClick={() =>
              run(async () => {
                setView((await api<QuizReviewAttemptView>(`/teacher/quiz-reviews/${attemptId}/release`, { method: 'POST', body: {} })).data);
                toast(t('quizReview.saved'));
              })
            }
          >
            {t('quizReview.release')}
          </Button>
        )}
        <Button
          variant="secondary"
          loading={busy}
          title={t('quizReview.rescoreHint')}
          onClick={() =>
            run(async () => {
              const r = await api<QuizRescoreResult>(`/teacher/lessons/${view.lesson.id}/quiz/rescore`, { method: 'POST', body: {} });
              toast(t('quizReview.rescored', { count: r.data.rescoredCount, changed: r.data.changedCount }));
              await load();
            })
          }
        >
          {t('quizReview.rescore')}
        </Button>
      </div>

      {view.questions.map((q, qi) => (
        <QuestionCard
          key={q.id}
          q={q}
          n={qi + 1}
          attemptId={attemptId}
          onSaved={(v) => {
            setView(v);
            toast(t('quizReview.saved'));
          }}
        />
      ))}

      {view.events.length > 0 && (
        <section className={`card ${s.card}`}>
          <h2>{t('quizReview.history')}</h2>
          <ul>
            {view.events.map((e) => (
              <li key={e.id}>
                <small>
                  {name(e.questionId)} —{' '}
                  {t('quizReview.historyRow', { actor: e.actor.name ?? t('quizReview.unnamed'), from: e.fromPoints ?? '—', to: e.toPoints })}
                  {e.comment ? ` · ${e.comment}` : ''}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function answerText(q: QuizReviewQuestionView): string {
  const a = q.answer;
  if (!a) return '';
  if (a.text) return a.text;
  if (a.optionIds?.length) return t('quizReview.answerOptions', { ids: a.optionIds.join(', ') });
  if (a.value !== undefined) return String(a.value);
  if (a.grid) return JSON.stringify(a.grid);
  return '';
}

function QuestionCard({ q, n, attemptId, onSaved }: { q: QuizReviewQuestionView; n: number; attemptId: string; onSaved: (v: QuizReviewAttemptView) => void }) {
  const [points, setPoints] = useState(String(q.result.pointsAwarded));
  const [comment, setComment] = useState(q.result.comment ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = answerText(q);
  useUnsavedWarning(points !== String(q.result.pointsAwarded) || comment !== (q.result.comment ?? ''));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { grades: [{ questionId: q.id, points: Number(points), ...(comment.trim() ? { comment } : {}) }] };
      onSaved((await api<QuizReviewAttemptView>(`/teacher/quiz-reviews/${attemptId}/grade`, { method: 'POST', body })).data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`card ${s.card} ${q.result.needsReview ? s.cardTodo : s.cardDone}`} aria-labelledby={`q-${q.id}`}>
      <div className={s.rowBetween}>
        <h2 id={`q-${q.id}`} className={s.sectionTitle}>
          <span className={s.sub}>{t('teacherUi.reviewQuestionN', { n })}. </span>
          {q.text}
        </h2>
        {q.result.needsReview && <span className="badge-status">{t('quizReview.needsReview')}</span>}
      </div>
      <p className={`${s.answerBox} ${s.pre}`}>{text || <span className="muted">{t('quizReview.noAnswer')}</span>}</p>
      {q.files.map((f, i) => (
        <a key={f.key} className="btn" href={f.url} target="_blank" rel="noopener noreferrer">
          {t('quizReview.openFile', { n: i + 1 })}
        </a>
      ))}
      <form onSubmit={save} className={s.form}>
        <label className={s.inline}>
          {t('quizReview.points')}
          <input
            className={`input ${s.scoreInput}`}
            name={`points-${q.id}`}
            type="number"
            inputMode="numeric"
            autoComplete="off"
            required
            min={0}
            max={q.maxPoints}
            step={1}
            value={points}
            onChange={(e) => setPoints(e.target.value)}
          />
          <span className="muted">{t('quizReview.pointsOf', { max: q.maxPoints })}</span>
        </label>
        <label className={s.field}>
          {t('quizReview.comment')}
          <textarea
            className="input"
            name={`comment-${q.id}`}
            autoComplete="off"
            rows={2}
            maxLength={QUIZ_GRADE_COMMENT_MAX}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        {error && (
          <small role="alert" className={s.error}>
            {error}
          </small>
        )}
        <Button type="submit" className={s.startSelf} loading={busy} loadingLabel={t('teacherUi.reviewSaving')}>
          {t('quizReview.save')}
        </Button>
      </form>
    </section>
  );
}
