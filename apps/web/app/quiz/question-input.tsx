'use client';

import { useId, useState } from 'react';
import { t } from '@/lib/i18n';
import { orderedOptions } from './quiz-flow';
import { QuizMediaView } from './quiz-media';
import type { QuizAnswerV2, QuizAttemptOrder, QuizQuestion } from './quiz-types';
import styles from './quiz.module.css';

/** Файл асуултын upload: файлыг хадгалаад хадгалалтын түлхүүр буцаана (явцыг `onProgress` 0–100). */
export type QuizFileUploader = (file: File, questionId: string, onProgress: (percent: number) => void) => Promise<{ key: string }>;

export interface QuestionInputProps {
  question: QuizQuestion;
  answer: QuizAnswerV2 | undefined;
  onChange: (answer: QuizAnswerV2) => void;
  order?: QuizAttemptOrder | null;
  disabled?: boolean;
  /** Файл асуулт: байхгүй бол (builder preview) upload идэвхгүй. */
  uploadFile?: QuizFileUploader;
}

const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const pad = (n: number | string) => String(n).padStart(2, '0');

/**
 * Нэг асуултын оролт (бүх 11 төрөл; `dropdown` = single-ийн select харагдац).
 * Controlled: `answer`/`onChange`. Learner player болон багшийн builder preview хоёулаа ашиглана.
 */
export function QuestionInput({ question: q, answer, onChange, order = null, disabled, uploadFile }: QuestionInputProps) {
  const name = useId();
  const base = { questionId: q.id };
  const set = (patch: Omit<QuizAnswerV2, 'questionId'>) => onChange({ ...base, ...patch });

  switch (q.type) {
    case 'single': {
      const picked = answer?.optionIds?.[0];
      return (
        <div className={styles.options} role="radiogroup" aria-label={q.text}>
          {orderedOptions(q, q.options, order).map((o) => (
            <label key={o.id} className={styles.option}>
              <input type="radio" name={name} disabled={disabled} checked={picked === o.id} onChange={() => set({ optionIds: [o.id] })} />
              <span className={styles.optionBody}>
                {o.text}
                <QuizMediaView media={o.media} alt={o.text} />
              </span>
            </label>
          ))}
        </div>
      );
    }
    case 'dropdown':
      return (
        <select
          className={`input ${styles.field}`}
          aria-label={q.text}
          disabled={disabled}
          value={answer?.optionIds?.[0] ?? ''}
          onChange={(e) => set({ optionIds: e.target.value ? [e.target.value] : [] })}
        >
          <option value="">{t('quiz.choose')}</option>
          {orderedOptions(q, q.options, order).map((o) => (
            <option key={o.id} value={o.id}>
              {o.text}
            </option>
          ))}
        </select>
      );
    case 'multiple': {
      const cur = answer?.optionIds ?? [];
      return (
        <div className={styles.options} role="group" aria-label={q.text}>
          {orderedOptions(q, q.options, order).map((o) => (
            <label key={o.id} className={styles.option}>
              <input
                type="checkbox"
                disabled={disabled}
                checked={cur.includes(o.id)}
                onChange={() => set({ optionIds: cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id] })}
              />
              <span className={styles.optionBody}>
                {o.text}
                <QuizMediaView media={o.media} alt={o.text} />
              </span>
            </label>
          ))}
        </div>
      );
    }
    case 'short':
      return (
        <input
          className={`input ${styles.field}`}
          aria-label={q.text}
          disabled={disabled}
          maxLength={500}
          value={answer?.text ?? ''}
          onChange={(e) => set({ text: e.target.value })}
          placeholder={t('quiz.shortPlaceholder')}
        />
      );
    case 'paragraph': {
      const text = answer?.text ?? '';
      return (
        <div>
          <textarea
            className={`input ${styles.field}`}
            aria-label={q.text}
            rows={5}
            disabled={disabled}
            maxLength={q.maxLength}
            value={text}
            onChange={(e) => set({ text: e.target.value })}
            placeholder={t('quiz.paragraphPlaceholder')}
          />
          <p className={styles.counter} aria-live="off">
            {text.length} / {q.maxLength}
          </p>
        </div>
      );
    }
    case 'scale': {
      const values = Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i);
      return (
        <div className={styles.scale} role="radiogroup" aria-label={q.text}>
          {q.minLabel && <span className={styles.scaleLabel}>{q.minLabel}</span>}
          {values.map((v) => (
            <label key={v} className={styles.scaleItem}>
              <span>{v}</span>
              <input type="radio" name={name} disabled={disabled} checked={Number(answer?.value) === v && answer?.value !== undefined && answer.value !== ''} onChange={() => set({ value: v })} />
            </label>
          ))}
          {q.maxLabel && <span className={styles.scaleLabel}>{q.maxLabel}</span>}
        </div>
      );
    }
    case 'gridSingle':
    case 'gridMultiple': {
      const multi = q.type === 'gridMultiple';
      const grid = answer?.grid ?? {};
      const toggle = (rowId: string, colId: string) => {
        const cur = grid[rowId] ?? [];
        const next = multi ? (cur.includes(colId) ? cur.filter((x) => x !== colId) : [...cur, colId]) : [colId];
        set({ grid: { ...grid, [rowId]: next } });
      };
      return (
        <div className={styles.gridWrap}>
          <table className={styles.grid}>
            <thead>
              <tr>
                <td />
                {q.columns.map((c) => (
                  <th key={c.id} scope="col">
                    {c.text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.text}</th>
                  {q.columns.map((c) => (
                    <td key={c.id}>
                      <input
                        type={multi ? 'checkbox' : 'radio'}
                        name={`${name}-${r.id}`}
                        aria-label={`${r.text} — ${c.text}`}
                        disabled={disabled}
                        checked={(grid[r.id] ?? []).includes(c.id)}
                        onChange={() => toggle(r.id, c.id)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case 'date':
      return <DateInput question={q} value={typeof answer?.value === 'string' ? answer.value : ''} disabled={disabled} onChange={(value) => set({ value })} />;
    case 'time':
      return (
        <input
          className={`input ${styles.field}`}
          type="time"
          aria-label={q.text}
          disabled={disabled}
          value={typeof answer?.value === 'string' ? answer.value : ''}
          onChange={(e) => set({ value: e.target.value })}
        />
      );
    case 'file':
      return <FileInput question={q} keys={answer?.fileKeys ?? []} disabled={disabled} uploadFile={uploadFile} onChange={(fileKeys) => set({ fileKeys })} />;
  }
}

function DateInput({
  question: q,
  value,
  disabled,
  onChange,
}: {
  question: Extract<QuizQuestion, { type: 'date' }>;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  if (q.includeYear) {
    return (
      <input className={`input ${styles.field}`} type="date" aria-label={q.text} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />
    );
  }
  // Жилгүй: "MM-DD"
  const [mm = '', dd = ''] = value.split('-');
  const emit = (m: string, d: string) => onChange(m && d ? `${m}-${d}` : m || d ? `${m}-${d}` : '');
  return (
    <div className={styles.scale}>
      <select className="input" aria-label={t('quiz.month')} disabled={disabled} value={mm} onChange={(e) => emit(e.target.value, dd)}>
        <option value="">{t('quiz.month')}</option>
        {Array.from({ length: 12 }, (_, i) => pad(i + 1)).map((m) => (
          <option key={m} value={m}>
            {Number(m)}
          </option>
        ))}
      </select>
      <select className="input" aria-label={t('quiz.day')} disabled={disabled} value={dd} onChange={(e) => emit(mm, e.target.value)}>
        <option value="">{t('quiz.day')}</option>
        {MONTH_DAYS.map((d) => (
          <option key={d} value={pad(d)}>
            {d}
          </option>
        ))}
      </select>
    </div>
  );
}

function FileInput({
  question: q,
  keys,
  disabled,
  uploadFile,
  onChange,
}: {
  question: Extract<QuizQuestion, { type: 'file' }>;
  keys: string[];
  disabled?: boolean;
  uploadFile?: QuizFileUploader;
  onChange: (keys: string[]) => void;
}) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const full = keys.length >= q.maxFiles;
  const mbLimit = Math.round(q.maxBytes / 1024 / 1024);

  async function pick(file: File | undefined) {
    if (!file || !uploadFile) return;
    setError(null);
    if (file.size > q.maxBytes) return setError(t('quiz.fileTooLarge', { mb: mbLimit }));
    if (q.allowedMime.length > 0 && !q.allowedMime.some((m) => (m.endsWith('/*') ? file.type.startsWith(m.slice(0, -1)) : file.type === m))) {
      return setError(t('quiz.fileTypeNotAllowed'));
    }
    setProgress(0);
    try {
      const { key } = await uploadFile(file, q.id, setProgress);
      setNames((n) => ({ ...n, [key]: file.name }));
      onChange([...keys, key]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('quiz.fileUploadFailed'));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className={styles.options}>
      <input
        className={`input ${styles.field}`}
        type="file"
        aria-label={q.text}
        accept={q.allowedMime.join(',') || undefined}
        disabled={disabled || full || progress !== null || !uploadFile}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <p className={styles.counter}>{t('quiz.fileLimits', { count: q.maxFiles, mb: mbLimit })}</p>
      {progress !== null && (
        <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={t('quiz.fileUploading')}>
          <div className={styles.barFill} style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && (
        <p role="alert" className={styles.invalidMsg}>
          {error}
        </p>
      )}
      {keys.length > 0 && (
        <ul className={styles.fileList}>
          {keys.map((k) => (
            <li key={k}>
              {names[k] ?? t('quiz.fileUploaded')}{' '}
              <button type="button" className="btn btn-ghost btn-small" disabled={disabled} onClick={() => onChange(keys.filter((x) => x !== k))}>
                {t('quiz.fileRemove')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
