'use client';

import { useContext, useState } from 'react';
import type { UploadTicket } from '@lms/shared';
import { api, errorText } from '@/lib/client-api';
import { t } from '@/lib/i18n';
import { uploadFile } from '@/lib/upload';
import { QuizLessonContext, QuizMediaView } from '../../../../quiz/quiz-media';
import { Button } from '../../../../ui/button';
import { newId } from './quiz-model';
import {
  QUIZ_MAX_ACCEPTED,
  QUIZ_MAX_FILE_BYTES,
  QUIZ_MAX_GRID_COLUMNS,
  QUIZ_MAX_GRID_ROWS,
  QUIZ_MAX_PARAGRAPH,
  type BranchOption,
  type QuizMedia,
  type QuizQuestion,
  type QuizSection,
} from './quiz-types';
import q from './quiz-editor.module.css';

const MAX_OPTIONS = 20;

/** YouTube холбоос эсвэл 11 тэмдэгтийн id-аас videoId гаргана. */
export function parseYoutubeId(input: string): string | null {
  const v = input.trim();
  if (/^[\w-]{11}$/.test(v)) return v;
  const m = /(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([\w-]{11})/.exec(v);
  return m ? m[1]! : null;
}

/** Зураг (fileKey) эсвэл YouTube-ийн нэг media талбар. */
export function MediaField({ value, onChange }: { value: QuizMedia | null; onChange: (m: QuizMedia | null) => void }) {
  const kind = value?.kind ?? 'none';
  return (
    <div className={q.mediaRow}>
      <select
        className="input"
        aria-label={t('quiz.mediaKind')}
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          onChange(k === 'youtube' ? { kind: 'youtube', videoId: '' } : k === 'image' ? { kind: 'image', fileKey: '' } : null);
        }}
      >
        <option value="none">{t('quiz.mediaNone')}</option>
        <option value="image">{t('quiz.mediaImage')}</option>
        <option value="youtube">{t('quiz.mediaYoutube')}</option>
      </select>
      {value?.kind === 'youtube' && (
        <input
          className="input"
          name="youtube"
          autoComplete="off"
          placeholder={t('quiz.mediaYoutubePlaceholder')}
          aria-label={t('quiz.mediaYoutube')}
          defaultValue={value.videoId}
          onChange={(e) => onChange({ kind: 'youtube', videoId: parseYoutubeId(e.target.value) ?? '' })}
        />
      )}
      {value?.kind === 'image' && <ImageUpload value={value.fileKey} onChange={(fileKey) => onChange({ kind: 'image', fileKey })} />}
    </div>
  );
}

/** Зураг upload: signed URL → PUT → confirm (ticket 53). Lesson id-г `QuizLessonContext`-оос авна. */
function ImageUpload({ value, onChange }: { value: string; onChange: (fileKey: string) => void }) {
  const lessonId = useContext(QuizLessonContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file || !lessonId) return;
    setBusy(true);
    setError(null);
    try {
      const contentType = file.type || 'application/octet-stream';
      const ticket = (
        await api<UploadTicket>(`/teacher/lessons/${lessonId}/quiz-image-upload`, {
          method: 'POST',
          body: { contentType, size: file.size },
        })
      ).data;
      await uploadFile(ticket, file, contentType);
      const done = (
        await api<{ fileKey: string }>(`/teacher/lessons/${lessonId}/quiz-image-confirm`, {
          method: 'POST',
          body: { fileKey: ticket.key },
        })
      ).data;
      onChange(done.fileKey);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        aria-label={t('quiz.mediaImage')}
        disabled={busy || !lessonId}
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <QuizMediaView media={value ? { kind: 'image', fileKey: value } : null} />
      {error && <small role="alert">{error}</small>}
    </span>
  );
}

const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Math.floor(Number(v) || 0)));

interface Props {
  question: QuizQuestion;
  sections: QuizSection[];
  onChange: (next: QuizQuestion) => void;
}

/** Төрөл бүрийн талбарууд (сонголт + зөв хариу + goTo, богино хариулт, scale, grid, date/time, file). */
export function QuestionFields({ question, sections, onChange }: Props) {
  const set = (patch: Record<string, unknown>) => onChange({ ...question, ...patch } as QuizQuestion);

  switch (question.type) {
    case 'single':
    case 'dropdown':
    case 'multiple': {
      const multi = question.type === 'multiple';
      const options = question.options as BranchOption[];
      const correct = question.correctOptionIds;
      const toggle = (id: string, on: boolean) =>
        set({ correctOptionIds: multi ? (on ? [...correct, id] : correct.filter((x) => x !== id)) : on ? [id] : [] });
      const setOption = (i: number, patch: Partial<BranchOption>) => set({ options: options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
      return (
        <div className={q.stack}>
          {options.map((o, i) => (
            <div key={o.id} className={q.optionBlock}>
              <div className={q.optionRow}>
                <input
                  type={multi ? 'checkbox' : 'radio'}
                  name={`correct-${question.id}`}
                  checked={correct.includes(o.id)}
                  aria-label={t('quiz.editorCorrect')}
                  title={t('quiz.editorCorrect')}
                  onChange={(e) => toggle(o.id, e.target.checked)}
                />
                <input
                  className="input"
                  name={`option-${o.id}`}
                  autoComplete="off"
                  maxLength={500}
                  placeholder={t('quiz.editorOption')}
                  aria-label={t('quiz.editorOption')}
                  value={o.text}
                  onChange={(e) => setOption(i, { text: e.target.value })}
                />
                {!multi && (
                  <select
                    className="input"
                    aria-label={t('quiz.goTo')}
                    value={o.goToSectionId ?? ''}
                    onChange={(e) => setOption(i, { goToSectionId: e.target.value === '' ? null : e.target.value })}
                  >
                    <option value="">{t('quiz.goToNext')}</option>
                    {sections.map((s, si) => (
                      <option key={s.id} value={s.id}>
                        {t('quiz.goToSection', { n: si + 1 })}
                        {s.title ? ` — ${s.title}` : ''}
                      </option>
                    ))}
                    <option value="submit">{t('quiz.goToSubmit')}</option>
                  </select>
                )}
                <Button variant="ghost" size="sm" disabled={options.length <= 2} onClick={() => set({ options: options.filter((_, j) => j !== i), correctOptionIds: correct.filter((x) => x !== o.id) })}>
                  {t('quiz.editorRemove')}
                </Button>
              </div>
              <MediaField value={o.media} onChange={(m) => setOption(i, { media: m })} />
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            className={q.startSelf}
            disabled={options.length >= MAX_OPTIONS}
            onClick={() => set({ options: [...options, multi ? { id: newId(), text: '', media: null } : { id: newId(), text: '', media: null, goToSectionId: null }] })}
          >
            {t('quiz.editorAddOption')}
          </Button>
        </div>
      );
    }

    case 'short':
      return (
        <div className={q.stack}>
          <label className={q.field}>
            {t('quiz.acceptedAnswers')}
            <textarea
              className="input"
              name={`accepted-${question.id}`}
              autoComplete="off"
              rows={3}
              placeholder={t('quiz.acceptedHint', { max: QUIZ_MAX_ACCEPTED })}
              defaultValue={question.acceptedAnswers.join('\n')}
              onChange={(e) =>
                set({
                  acceptedAnswers: e.target.value
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <div className={q.grid2}>
            <label className={q.field}>
              {t('quiz.tolerance')}
              <input
                className="input"
                name={`tol-${question.id}`}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                autoComplete="off"
                placeholder={t('quiz.toleranceNone')}
                value={question.numericTolerance ?? ''}
                onChange={(e) => set({ numericTolerance: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className={q.field}>
              {t('quiz.gradingMode')}
              <select className="input" value={question.gradingMode} onChange={(e) => set({ gradingMode: e.target.value })}>
                <option value="auto">{t('quiz.grading.auto')}</option>
                <option value="hybrid">{t('quiz.grading.hybrid')}</option>
                <option value="manual">{t('quiz.grading.manual')}</option>
              </select>
            </label>
          </div>
        </div>
      );

    case 'paragraph':
      return (
        <label className={`${q.field} ${q.narrow}`}>
          {t('quiz.maxLength')}
          <input
            className="input"
            name={`maxlen-${question.id}`}
            type="number"
            inputMode="numeric"
            autoComplete="off"
            min={1}
            max={QUIZ_MAX_PARAGRAPH}
            value={question.maxLength}
            onChange={(e) => set({ maxLength: num(e.target.value, 1, QUIZ_MAX_PARAGRAPH) })}
          />
          <small className={q.hint}>{t('quiz.manualOnly')}</small>
        </label>
      );

    case 'scale': {
      const values = Array.from({ length: question.max - question.min + 1 }, (_, i) => question.min + i);
      return (
        <div className={q.stack}>
          <div className={q.grid2}>
            <label className={q.field}>
              {t('quiz.scaleMin')}
              <select className="input" value={question.min} onChange={(e) => set({ min: Number(e.target.value) as 0 | 1, correctValue: null })}>
                <option value={0}>0</option>
                <option value={1}>1</option>
              </select>
            </label>
            <label className={q.field}>
              {t('quiz.scaleMax')}
              <select className="input" value={question.max} onChange={(e) => set({ max: Number(e.target.value), correctValue: null })}>
                {Array.from({ length: 9 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={q.field}>
              {t('quiz.scaleMinLabel')}
              <input className="input" name={`minl-${question.id}`} autoComplete="off" maxLength={100} value={question.minLabel} onChange={(e) => set({ minLabel: e.target.value })} />
            </label>
            <label className={q.field}>
              {t('quiz.scaleMaxLabel')}
              <input className="input" name={`maxl-${question.id}`} autoComplete="off" maxLength={100} value={question.maxLabel} onChange={(e) => set({ maxLabel: e.target.value })} />
            </label>
          </div>
          <label className={`${q.field} ${q.narrow}`}>
            {t('quiz.correctValue')}
            <select className="input" value={question.correctValue ?? ''} onChange={(e) => set({ correctValue: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">{t('quiz.noCorrectValue')}</option>
              {values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
      );
    }

    case 'gridSingle':
    case 'gridMultiple': {
      const multi = question.type === 'gridMultiple';
      const { rows, columns, correct } = question;
      const setCell = (rowId: string, colId: string, on: boolean) => {
        const cur = correct[rowId] ?? [];
        set({ correct: { ...correct, [rowId]: multi ? (on ? [...cur, colId] : cur.filter((c) => c !== colId)) : on ? [colId] : [] } });
      };
      return (
        <div className={q.stack}>
          <div className={q.grid2}>
            <div className={q.stack}>
              <strong>{t('quiz.gridRows')}</strong>
              {rows.map((r, i) => (
                <div key={r.id} className={q.optionRow}>
                  <input
                    className="input"
                    name={`row-${r.id}`}
                    autoComplete="off"
                    maxLength={300}
                    aria-label={t('quiz.gridRow')}
                    placeholder={t('quiz.gridRow')}
                    value={r.text}
                    onChange={(e) => set({ rows: rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={rows.length <= 1}
                    onClick={() => set({ rows: rows.filter((_, j) => j !== i), correct: Object.fromEntries(Object.entries(correct).filter(([k]) => k !== r.id)) })}
                  >
                    {t('quiz.editorRemove')}
                  </Button>
                </div>
              ))}
              <Button variant="secondary" size="sm" className={q.startSelf} disabled={rows.length >= QUIZ_MAX_GRID_ROWS} onClick={() => set({ rows: [...rows, { id: newId(), text: '' }] })}>
                {t('quiz.gridAddRow')}
              </Button>
            </div>
            <div className={q.stack}>
              <strong>{t('quiz.gridColumns')}</strong>
              {columns.map((c, i) => (
                <div key={c.id} className={q.optionRow}>
                  <input
                    className="input"
                    name={`col-${c.id}`}
                    autoComplete="off"
                    maxLength={300}
                    aria-label={t('quiz.gridColumn')}
                    placeholder={t('quiz.gridColumn')}
                    value={c.text}
                    onChange={(e) => set({ columns: columns.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={columns.length <= 1}
                    onClick={() =>
                      set({
                        columns: columns.filter((_, j) => j !== i),
                        correct: Object.fromEntries(Object.entries(correct).map(([k, v]) => [k, v.filter((x) => x !== c.id)])),
                      })
                    }
                  >
                    {t('quiz.editorRemove')}
                  </Button>
                </div>
              ))}
              <Button variant="secondary" size="sm" className={q.startSelf} disabled={columns.length >= QUIZ_MAX_GRID_COLUMNS} onClick={() => set({ columns: [...columns, { id: newId(), text: '' }] })}>
                {t('quiz.gridAddColumn')}
              </Button>
            </div>
          </div>
          <strong>{t('quiz.gridCorrect')}</strong>
          <div className={q.gridScroll}>
            <table className={q.gridTable}>
              <thead>
                <tr>
                  <th />
                  {columns.map((c) => (
                    <th key={c.id}>{c.text || '—'}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.text || '—'}</th>
                    {columns.map((c) => (
                      <td key={c.id}>
                        <input
                          type={multi ? 'checkbox' : 'radio'}
                          name={`grid-${r.id}`}
                          aria-label={`${r.text} / ${c.text}`}
                          checked={(correct[r.id] ?? []).includes(c.id)}
                          onChange={(e) => setCell(r.id, c.id, e.target.checked)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small className={q.hint}>{t('quiz.gridPointsPerRow')}</small>
        </div>
      );
    }

    case 'date':
      return (
        <div className={q.stack}>
          <label className={q.inline}>
            <input
              type="checkbox"
              checked={question.includeYear}
              onChange={(e) => set({ includeYear: e.target.checked, correctValue: null })}
            />
            {t('quiz.includeYear')}
          </label>
          <label className={`${q.field} ${q.narrow}`}>
            {t('quiz.correctValue')}
            {question.includeYear ? (
              <input className="input" name={`date-${question.id}`} type="date" value={question.correctValue ?? ''} onChange={(e) => set({ correctValue: e.target.value || null })} />
            ) : (
              <input
                className="input"
                name={`date-${question.id}`}
                autoComplete="off"
                placeholder="MM-DD"
                pattern="\d{2}-\d{2}"
                maxLength={5}
                value={question.correctValue ?? ''}
                onChange={(e) => set({ correctValue: e.target.value || null })}
              />
            )}
            <small className={q.hint}>{t('quiz.noCorrectValue')}</small>
          </label>
        </div>
      );

    case 'time':
      return (
        <label className={`${q.field} ${q.narrow}`}>
          {t('quiz.correctValue')}
          <input className="input" name={`time-${question.id}`} type="time" value={question.correctValue ?? ''} onChange={(e) => set({ correctValue: e.target.value || null })} />
          <small className={q.hint}>{t('quiz.noCorrectValue')}</small>
        </label>
      );

    case 'file':
      return (
        <div className={q.stack}>
          <div className={q.grid2}>
            <label className={q.field}>
              {t('quiz.maxFiles')}
              <input
                className="input"
                name={`maxfiles-${question.id}`}
                type="number"
                inputMode="numeric"
                autoComplete="off"
                min={1}
                max={10}
                value={question.maxFiles}
                onChange={(e) => set({ maxFiles: num(e.target.value, 1, 10) })}
              />
            </label>
            <label className={q.field}>
              {t('quiz.maxMb')}
              <input
                className="input"
                name={`maxmb-${question.id}`}
                type="number"
                inputMode="numeric"
                autoComplete="off"
                min={1}
                max={QUIZ_MAX_FILE_BYTES / 1024 / 1024}
                value={Math.round(question.maxBytes / 1024 / 1024)}
                onChange={(e) => set({ maxBytes: num(e.target.value, 1, QUIZ_MAX_FILE_BYTES / 1024 / 1024) * 1024 * 1024 })}
              />
            </label>
          </div>
          <label className={q.field}>
            {t('quiz.allowedMime')}
            <input
              className="input"
              name={`mime-${question.id}`}
              autoComplete="off"
              placeholder="image/png, application/pdf"
              defaultValue={question.allowedMime.join(', ')}
              onChange={(e) =>
                set({
                  allowedMime: e.target.value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
            />
            <small className={q.hint}>{t('quiz.manualOnly')}</small>
          </label>
        </div>
      );
  }
}
