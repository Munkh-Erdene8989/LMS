'use client';

import { useEffect, useState } from 'react';
import type { QuizQuestionSummary, QuizSummary } from '@lms/shared';
import { api, ApiRequestError } from '@/lib/client-api';
import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import s from '../../teacher.module.css';

interface Bar {
  key: string;
  label: string;
  count: number;
  highlight?: boolean;
}

/**
 * Хэвтээ баганан график (plain SVG, `--chart-1`; зөв сонголт `--chart-2`). Тоо ба хувь label-д бичигдэх тул
 * өнгөнөөс гадна текстээр бас уншигдана (a11y); `role="img"` + тайлбар нь бүх утгыг жагсаана.
 */
function BarList({ bars, total }: { bars: Bar[]; total: number }) {
  const max = Math.max(1, ...bars.map((b) => b.count));
  const label = bars.map((b) => `${b.label}: ${b.count}`).join(', ');
  const ROW = 26;
  const W = 320;
  return (
    <div className={s.responseBars}>
      <svg className={s.chart} viewBox={`0 0 ${W} ${bars.length * ROW}`} role="img" aria-label={label}>
        {bars.map((b, i) => {
          const w = Math.max(b.count === 0 ? 0 : 2, Math.round((b.count / max) * (W - 2)));
          return (
            <rect key={b.key} x={0} y={i * ROW + 14} width={w} height={8} rx={2} fill={b.highlight ? 'var(--chart-2)' : 'var(--chart-1)'} />
          );
        })}
        {bars.map((b, i) => (
          <text key={`t${b.key}`} x={0} y={i * ROW + 11}>
            {b.label.length > 48 ? `${b.label.slice(0, 47)}…` : b.label}
            {` · ${formatNumber(b.count)}${total > 0 ? ` (${Math.round((b.count * 100) / total)}%)` : ''}`}
          </text>
        ))}
      </svg>
    </div>
  );
}

function QuestionCard({ q, index }: { q: QuizQuestionSummary; index: number }) {
  return (
    <article className={s.responseCard}>
      <h4>
        {index + 1}. {q.text || t('quizSummary.untitled')}
      </h4>
      <p className="muted">
        {t('quizSummary.responses', { count: formatNumber(q.responseCount) })}
        {q.correctPercent !== null && ` · ${t('quizSummary.correct', { percent: q.correctPercent })}`}
        {q.pendingCount > 0 && ` · ${t('quizSummary.pending', { count: q.pendingCount })}`}
      </p>
      {q.options && (
        <BarList total={q.responseCount} bars={q.options.map((o) => ({ key: o.id, label: o.text, count: o.count, highlight: o.correct }))} />
      )}
      {q.scale && <BarList total={q.responseCount} bars={q.scale.map((b) => ({ key: String(b.value), label: String(b.value), count: b.count }))} />}
      {q.grid?.map((row) => (
        <div key={row.rowId}>
          <h5>{row.text}</h5>
          <BarList total={q.responseCount} bars={row.columns.map((c) => ({ key: c.columnId, label: c.text, count: c.count }))} />
        </div>
      ))}
      {q.topAnswers &&
        (q.topAnswers.length === 0 ? (
          <p className="muted">{t('quizSummary.noAnswers')}</p>
        ) : (
          <BarList total={q.responseCount} bars={q.topAnswers.map((a) => ({ key: a.text, label: a.text, count: a.count }))} />
        ))}
    </article>
  );
}

/** Quiz lesson-ий "Хариултууд" таб (ticket 56): илгээсэн тоо, дундаж/медиан, асуулт бүрийн тархалт. */
export function QuizResponses({ lessonId }: { lessonId: string }) {
  const [data, setData] = useState<QuizSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<QuizSummary>(`/teacher/lessons/${lessonId}/quiz/summary`)
      .then((r) => live && setData(r.data))
      .catch((err: unknown) => live && setError(err instanceof ApiRequestError ? err.message : t('quizSummary.loadFailed')));
    return () => {
      live = false;
    };
  }, [lessonId]);

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="muted">{t('quizSummary.loading')}</p>;
  const dash = '—';
  return (
    <section className={s.responses} aria-label={t('quizSummary.title')}>
      <dl className={s.responseStats}>
        <div>
          <dt>{t('quizSummary.submitted')}</dt>
          <dd>{formatNumber(data.submittedCount)}</dd>
        </div>
        <div>
          <dt>{t('quizSummary.average')}</dt>
          <dd>{data.averagePercent === null ? dash : `${data.averagePercent}%`}</dd>
        </div>
        <div>
          <dt>{t('quizSummary.median')}</dt>
          <dd>{data.medianPercent === null ? dash : `${data.medianPercent}%`}</dd>
        </div>
        <div>
          <dt>{t('quizSummary.pendingTotal')}</dt>
          <dd>{formatNumber(data.pendingCount)}</dd>
        </div>
      </dl>
      {data.submittedCount === 0 ? (
        <p className="muted">{t('quizSummary.empty')}</p>
      ) : (
        data.questions.map((q, i) => <QuestionCard key={q.questionId} q={q} index={i} />)
      )}
    </section>
  );
}
