'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { t } from '@/lib/i18n';
import { Button } from '../ui/button';
import { Dialog, DialogActions } from '../ui/dialog';
import { Skeleton } from '../ui/skeleton';
import styles from './admin.module.css';

export { errorText } from '@/lib/client-api';

/** Алдааны мөр. `onRetry` өгвөл «Дахин оролдох» товч гарна — ачаалалтын алдаанд dead end үлдээхгүй. */
export function ErrorLine({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className={`${styles.error} ${styles.errorRow}`}>
      <span>{children}</span>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('admin.retry')}
        </Button>
      )}
    </div>
  );
}

/** Хуудасны толгой: нэг `<h1>`, нэмэлт тайлбар, баруун талын үйлдлүүд. */
export function PageHead({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <header className={styles.pageHead}>
      <div className={styles.pageHeadText}>
        <h1 className={styles.title}>{title}</h1>
        {hint && <p className={styles.hint}>{hint}</p>}
      </div>
      {children && <div className={styles.pageHeadActions}>{children}</div>}
    </header>
  );
}

/**
 * Filter/tab-ийн төлөвийг URL-ийн query-д хадгална (refresh, хуваалцах, Back ажиллана). Анхдагч утга URL-д
 * бичигдэхгүй. `allowed` өгвөл URL-аас ирсэн мэдэхгүй утгыг үл тоомсорлоно.
 * Админ хуудсууд нэвтрэлт тодорхой болсны дараа (зөвхөн client дээр) mount хийгддэг тул lazy init аюулгүй.
 */
export function useUrlState<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === 'undefined') return fallback;
    const raw = new URLSearchParams(window.location.search).get(key);
    if (raw === null) return fallback;
    return !allowed || (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  });
  const set = useCallback(
    (next: T) => {
      setValue(next);
      const url = new URL(window.location.href);
      if (next === fallback) url.searchParams.delete(key);
      else url.searchParams.set(key, next);
      window.history.replaceState(window.history.state, '', url);
    },
    [key, fallback],
  );
  return [value, set];
}

/** «Цааш үзэх» товч: ачаалж байх үед disabled + индикатор. */
export function LoadMore({ onLoad }: { onLoad: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <Button
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onLoad();
          } finally {
            setBusy(false);
          }
        }}
      >
        {t('admin.loadMore')}
      </Button>
    </div>
  );
}

/** Ачаалж байх үеийн skeleton (текст «Ачаалж байна…» оронд). */
export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label={t('ui.loading')} className={styles.stack}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={44} radius={12} />
      ))}
    </div>
  );
}

export function Pill({ tone = 'ok', children }: { tone?: 'ok' | 'err' | 'warn' | 'neutral'; children: ReactNode }) {
  const cls = [styles.pill, tone === 'err' && styles.pillErr, tone === 'warn' && styles.pillWarn, tone === 'neutral' && styles.pillNeutral]
    .filter(Boolean)
    .join(' ');
  return <span className={cls}>{children}</span>;
}

export interface TabItem<K extends string> {
  key: K;
  label: string;
}

/** Табын мөр: `aria-pressed` товчнууд (панелтай tablist биш, тиймээс role=tab ашиглахгүй). */
export function FilterTabs<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: TabItem<K>[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className={styles.tabs}>
      {items.map((i) => (
        <Button key={i.key} size="sm" variant={i.key === value ? 'primary' : 'secondary'} aria-pressed={i.key === value} onClick={() => onChange(i.key)}>
          {i.label}
        </Button>
      ))}
    </div>
  );
}

export interface ReasonDialogProps {
  open: boolean;
  onClose: () => void;
  /** Үйлдлийн нэр (гарчиг). */
  title: string;
  /** Нэмэлт тайлбар / баталгаажуулах өгүүлбэр. */
  description?: string;
  /** Талбарын label. */
  label: string;
  confirmLabel: string;
  danger?: boolean;
  minLength?: number;
  /** Талбарын анхны утга (жишээ нь нэр солих). */
  initialValue?: string;
  maxLength?: number;
  /** false бол нэг мөр input. */
  multiline?: boolean;
  /** Утга `trim` хийгдсэн. Алдааг дуудагч өөрөө барина. */
  onSubmit: (value: string) => void | Promise<void>;
}

/** Шалтгаан/тайлбар шаарддаг үйлдлийн Dialog form (window.prompt/confirm-ийн оронд). */
export function ReasonDialog({
  open,
  onClose,
  title,
  description,
  label,
  confirmLabel,
  danger,
  minLength = 1,
  initialValue = '',
  maxLength,
  multiline = true,
  onSubmit,
}: ReasonDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const fieldId = useId();
  const errorId = useId();

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setInvalid(false);
    }
  }, [open, initialValue]);

  const trimmed = value.trim();
  const valid = trimmed.length >= minLength;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!valid) {
      setInvalid(true);
      fieldRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await onSubmit(trimmed);
    } finally {
      setBusy(false);
      onClose();
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={title} description={description}>
      <form className={styles.dialogForm} onSubmit={submit} noValidate>
        <div className={styles.field}>
          <label htmlFor={fieldId}>{label}</label>
          {multiline ? (
            <textarea
              ref={fieldRef}
              id={fieldId}
              className={`input ${styles.textarea}`}
              rows={3}
              required={minLength > 0}
              maxLength={maxLength}
              aria-invalid={invalid && !valid ? true : undefined}
              aria-describedby={errorId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          ) : (
            <input
              ref={fieldRef}
              id={fieldId}
              className="input"
              required={minLength > 0}
              maxLength={maxLength}
              aria-invalid={invalid && !valid ? true : undefined}
              aria-describedby={errorId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
          <p id={errorId} className={styles.error} aria-live="polite">
            {invalid && !valid ? t('admin.reasonTooShort', { min: minLength }) : null}
          </p>
        </div>
        <DialogActions>
          <Button variant="secondary" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={busy} loadingLabel={t('admin.processing')}>
            {confirmLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
