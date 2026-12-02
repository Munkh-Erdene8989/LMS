'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '@/lib/i18n';
import { Button } from '../../../../ui/button';
import { useConfirm } from '../../../../ui/confirm';
import { MediaField, QuestionFields } from './question-fields';
import {
  blankQuestion,
  blankSection,
  changeType,
  duplicateQuestion,
  moveQuestion,
  moveSection,
  normalizeOrder,
  problems,
  removeSection,
} from './quiz-model';
import { QuizPreview } from './quiz-preview';
import { QUIZ_MAX_SECTIONS, QUIZ_QUESTION_TYPES, type QuizQuestion, type QuizSection, type StoredQuizV2 } from './quiz-types';
import q from './quiz-editor.module.css';

const clamp = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Math.floor(Number(v) || 0)));

function SettingsPanel({ value, onChange }: { value: StoredQuizV2['settings']; onChange: (s: StoredQuizV2['settings']) => void }) {
  const set = (patch: Partial<StoredQuizV2['settings']>) => onChange({ ...value, ...patch });
  return (
    <fieldset className={q.panel}>
      <legend>{t('quiz.settings')}</legend>
      <div className={q.grid3}>
        <label className={q.field}>
          {t('quiz.editorPass')}
          <input
            className="input"
            name="passPercent"
            type="number"
            inputMode="numeric"
            autoComplete="off"
            min={0}
            max={100}
            value={value.passPercent}
            onChange={(e) => set({ passPercent: clamp(e.target.value, 0, 100) })}
          />
        </label>
        <label className={q.field}>
          {t('quiz.maxAttempts')}
          <input
            className="input"
            name="maxAttempts"
            type="number"
            inputMode="numeric"
            autoComplete="off"
            min={1}
            placeholder={t('quiz.unlimited')}
            value={value.maxAttempts ?? ''}
            onChange={(e) => set({ maxAttempts: e.target.value === '' ? null : clamp(e.target.value, 1, 1000) })}
          />
        </label>
        <label className={q.field}>
          {t('quiz.releaseMode')}
          <select className="input" value={value.releaseMode} onChange={(e) => set({ releaseMode: e.target.value as 'immediate' | 'manual' })}>
            <option value="immediate">{t('quiz.release.immediate')}</option>
            <option value="manual">{t('quiz.release.manual')}</option>
          </select>
        </label>
        <label className={q.field}>
          {t('quiz.showCorrect')}
          <select className="input" value={value.showCorrect} onChange={(e) => set({ showCorrect: e.target.value as 'never' | 'afterPass' | 'always' })}>
            <option value="never">{t('quiz.showCorrectOpt.never')}</option>
            <option value="afterPass">{t('quiz.showCorrectOpt.afterPass')}</option>
            <option value="always">{t('quiz.showCorrectOpt.always')}</option>
          </select>
        </label>
      </div>
      <div className={q.checks}>
        <label className={q.inline}>
          <input type="checkbox" checked={value.shuffleQuestions} onChange={(e) => set({ shuffleQuestions: e.target.checked })} />
          {t('quiz.shuffleQuestions')}
        </label>
        <label className={q.inline}>
          <input type="checkbox" checked={value.shuffleOptions} onChange={(e) => set({ shuffleOptions: e.target.checked })} />
          {t('quiz.shuffleOptions')}
        </label>
        <label className={q.inline}>
          <input type="checkbox" checked={value.showMissed} onChange={(e) => set({ showMissed: e.target.checked })} />
          {t('quiz.showMissed')}
        </label>
        <label className={q.inline}>
          <input type="checkbox" checked={value.showPoints} onChange={(e) => set({ showPoints: e.target.checked })} />
          {t('quiz.showPoints')}
        </label>
      </div>
    </fieldset>
  );
}

interface CardProps {
  question: QuizQuestion;
  number: number;
  quiz: StoredQuizV2;
  flagged: boolean;
  onChange: (next: QuizQuestion) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  dragProps: { onDragStart: (e: React.DragEvent) => void; onDragEnd: () => void };
  dropProps: { onDragOver: (e: React.DragEvent) => void; onDrop: (e: React.DragEvent) => void };
}

function QuestionCard({ question, number, quiz, flagged, onChange, onDuplicate, onRemove, onMove, dragProps, dropProps }: CardProps) {
  const set = (patch: Partial<QuizQuestion>) => onChange({ ...question, ...patch } as QuizQuestion);
  return (
    <fieldset className={`${q.card} ${flagged ? q.flagged : ''}`} {...dropProps}>
      <legend>{t('quiz.editorQuestion', { n: number })}</legend>
      <div className={q.cardHead}>
        <span className={q.handle} draggable aria-hidden="true" title={t('quiz.drag')} {...dragProps}>
          ⋮⋮
        </span>
        <select className="input" aria-label={t('quiz.type')} value={question.type} onChange={(e) => onChange(changeType(question, e.target.value as QuizQuestion['type']))}>
          {QUIZ_QUESTION_TYPES.map((ty) => (
            <option key={ty} value={ty}>
              {t(`quiz.types.${ty}`)}
            </option>
          ))}
        </select>
        <label className={q.points}>
          {t('quiz.pointsLabel')}
          <input
            className="input"
            name={`points-${question.id}`}
            type="number"
            inputMode="numeric"
            autoComplete="off"
            min={0}
            max={100}
            value={question.points}
            onChange={(e) => set({ points: clamp(e.target.value, 0, 100) })}
          />
        </label>
      </div>
      <label className={q.field}>
        {t('quiz.editorQuestionText')}
        <textarea className="input" id={`qtext-${question.id}`} name={`text-${question.id}`} autoComplete="off" rows={2} maxLength={2000} value={question.text} onChange={(e) => set({ text: e.target.value })} />
      </label>
      <label className={q.field}>
        {t('quiz.description')}
        <input className="input" name={`desc-${question.id}`} autoComplete="off" maxLength={2000} value={question.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
      <MediaField value={question.media} onChange={(media) => set({ media })} />

      <QuestionFields question={question} sections={quiz.sections} onChange={onChange} />

      <details className={q.feedback}>
        <summary>{t('quiz.feedback')}</summary>
        <label className={q.field}>
          {t('quiz.feedbackCorrect')}
          <input className="input" name={`fbc-${question.id}`} autoComplete="off" maxLength={1000} value={question.feedback.correct} onChange={(e) => set({ feedback: { ...question.feedback, correct: e.target.value } })} />
        </label>
        <label className={q.field}>
          {t('quiz.feedbackIncorrect')}
          <input className="input" name={`fbi-${question.id}`} autoComplete="off" maxLength={1000} value={question.feedback.incorrect} onChange={(e) => set({ feedback: { ...question.feedback, incorrect: e.target.value } })} />
        </label>
      </details>

      <div className={q.cardFoot}>
        <label className={q.inline}>
          <input type="checkbox" checked={question.required} onChange={(e) => set({ required: e.target.checked })} />
          {t('quiz.required')}
        </label>
        <div className={q.actions}>
          <Button variant="ghost" size="sm" aria-label={t('quiz.moveUp')} title={t('quiz.moveUp')} onClick={() => onMove(-1)}>
            ↑
          </Button>
          <Button variant="ghost" size="sm" aria-label={t('quiz.moveDown')} title={t('quiz.moveDown')} onClick={() => onMove(1)}>
            ↓
          </Button>
          <Button variant="ghost" size="sm" onClick={onDuplicate}>
            {t('quiz.duplicate')}
          </Button>
          <Button variant="ghost" size="sm" onClick={onRemove}>
            {t('quiz.editorRemove')}
          </Button>
        </div>
      </div>
    </fieldset>
  );
}

function SectionHeader({
  section,
  index,
  total,
  sections,
  onChange,
  onMove,
  onRemove,
}: {
  section: QuizSection;
  index: number;
  total: number;
  sections: QuizSection[];
  onChange: (s: QuizSection) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const nextValue = section.next.kind === 'section' ? section.next.sectionId : section.next.kind;
  return (
    <div className={q.sectionHead}>
      <div className={q.sectionTitleRow}>
        <strong>{t('quiz.sectionN', { n: index + 1, total })}</strong>
        <div className={q.actions}>
          <Button variant="ghost" size="sm" disabled={index === 0} aria-label={t('quiz.moveUp')} onClick={() => onMove(-1)}>
            ↑
          </Button>
          <Button variant="ghost" size="sm" disabled={index === total - 1} aria-label={t('quiz.moveDown')} onClick={() => onMove(1)}>
            ↓
          </Button>
          <Button variant="ghost" size="sm" disabled={total <= 1} onClick={onRemove}>
            {t('quiz.removeSection')}
          </Button>
        </div>
      </div>
      <label className={q.field}>
        {t('quiz.sectionTitle')}
        <input className="input" name={`st-${section.id}`} autoComplete="off" maxLength={200} value={section.title} onChange={(e) => onChange({ ...section, title: e.target.value })} />
      </label>
      <label className={q.field}>
        {t('quiz.description')}
        <input className="input" name={`sd-${section.id}`} autoComplete="off" maxLength={2000} value={section.description} onChange={(e) => onChange({ ...section, description: e.target.value })} />
      </label>
      <MediaField value={section.media} onChange={(media) => onChange({ ...section, media })} />
      <label className={`${q.field} ${q.narrowWide}`}>
        {t('quiz.afterSection')}
        <select
          className="input"
          value={nextValue}
          onChange={(e) => {
            const v = e.target.value;
            onChange({ ...section, next: v === 'next' ? { kind: 'next' } : v === 'submit' ? { kind: 'submit' } : { kind: 'section', sectionId: v } });
          }}
        >
          <option value="next">{t('quiz.goToNext')}</option>
          {sections.map((s, si) =>
            si > index ? (
              <option key={s.id} value={s.id}>
                {t('quiz.goToSection', { n: si + 1 })}
                {s.title ? ` — ${s.title}` : ''}
              </option>
            ) : null,
          )}
          <option value="submit">{t('quiz.goToSubmit')}</option>
        </select>
      </label>
    </div>
  );
}

/**
 * Багшийн quiz v2 засварлагч (Google Form хэлбэр): тохиргоо, section, 11 төрлийн асуулт, чирж/сумаар дараалал,
 * хуулах/устгах/төрөл солих, preview, `problems()` анхааруулга. Хадгалах нь эх формын "Хадгалах" товчоор.
 */
export function QuizEditor({ value, onChange }: { value: StoredQuizV2; onChange: (next: StoredQuizV2) => void }) {
  const confirm = useConfirm();
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [focusId, setFocusId] = useState<string | null>(null);
  const dragId = useRef<string | null>(null);
  const issues = useMemo(() => problems(value), [value]);
  const flaggedQuestions = new Set(issues.map((i) => i.questionId).filter(Boolean));
  const totalPoints = value.questions.reduce((sum, x) => sum + x.points, 0);

  // Шинэ асуулт нэмэхэд текстийн талбар руу focus (keyboard урсгал тасрахгүй)
  useEffect(() => {
    if (!focusId) return;
    document.getElementById(`qtext-${focusId}`)?.focus();
    setFocusId(null);
  }, [focusId, value.questions]);

  async function removeQuestion(id: string) {
    const ok = await confirm({
      title: t('teacherUi.removeQuestionTitle'),
      body: t('teacherUi.removeQuestionBody'),
      confirmLabel: t('quiz.editorRemove'),
      danger: true,
    });
    if (ok) onChange({ ...value, questions: value.questions.filter((x) => x.id !== id) });
  }

  async function removeQuizSection(id: string, title: string) {
    const ok = await confirm({
      title: t('teacherUi.removeQuizSectionTitle'),
      body: title ? `${title}. ${t('teacherUi.removeQuizSectionBody')}` : t('teacherUi.removeQuizSectionBody'),
      confirmLabel: t('quiz.removeSection'),
      danger: true,
    });
    if (ok) onChange(removeSection(value, id));
  }

  const updateQuestion = (next: QuizQuestion) => onChange({ ...value, questions: value.questions.map((x) => (x.id === next.id ? next : x)) });
  const updateSection = (next: QuizSection) => onChange({ ...value, sections: value.sections.map((x) => (x.id === next.id ? next : x)) });

  function stepQuestion(question: QuizQuestion, dir: -1 | 1) {
    const si = value.sections.findIndex((s) => s.id === question.sectionId);
    const inSection = value.questions.filter((x) => x.sectionId === question.sectionId);
    const idx = inSection.findIndex((x) => x.id === question.id);
    if (dir === -1) {
      if (idx > 0) return onChange(moveQuestion(value, question.id, question.sectionId, idx - 1));
      const prev = value.sections[si - 1];
      if (prev) onChange(moveQuestion(value, question.id, prev.id, Infinity));
    } else {
      // Нэг байрлал доош = дараагийн элементийн ард (moveQuestion нь өөрийгөө хассан жагсаалтад индексжүүлнэ)
      if (idx < inSection.length - 1) return onChange(moveQuestion(value, question.id, question.sectionId, idx + 1));
      const next = value.sections[si + 1];
      if (next) onChange(moveQuestion(value, question.id, next.id, 0));
    }
  }

  const dropOn = (sectionId: string, index: number) => (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const id = dragId.current;
    dragId.current = null;
    if (id) onChange(moveQuestion(value, id, sectionId, index));
  };

  let counter = 0;
  return (
    <div className={q.root}>
      <div className={q.toolbar}>
        <div>
          <strong>{t('quiz.editorTitle')}</strong>
          <div className={q.hint}>{t('teacherUi.quizQuestionsCount', { count: value.questions.length, points: totalPoints })}</div>
        </div>
        <div className={q.actions} role="group" aria-label={t('teacherUi.quizViewMode')}>
          <Button variant={mode === 'edit' ? 'primary' : 'secondary'} size="sm" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>
            {t('quiz.modeEdit')}
          </Button>
          <Button variant={mode === 'preview' ? 'primary' : 'secondary'} size="sm" aria-pressed={mode === 'preview'} onClick={() => setMode('preview')}>
            {t('quiz.modePreview')}
          </Button>
        </div>
      </div>

      {issues.length > 0 && (
        <div className={q.problems} role="status">
          <strong>{t('quiz.problemsTitle', { n: issues.length })}</strong>
          <ul>
            {issues.map((i, k) => (
              <li key={`${i.key}-${i.questionId ?? i.sectionId ?? ''}-${k}`}>{t(i.key as never, i.params as never)}</li>
            ))}
          </ul>
        </div>
      )}

      {mode === 'preview' ? (
        <QuizPreview quiz={value} />
      ) : (
        <>
          <SettingsPanel value={value.settings} onChange={(settings) => onChange({ ...value, settings })} />

          {value.sections.map((section, si) => {
            const list = value.questions.filter((x) => x.sectionId === section.id);
            return (
              <section key={section.id} className={q.section} onDragOver={(e) => e.preventDefault()} onDrop={dropOn(section.id, Infinity)}>
                <SectionHeader
                  section={section}
                  index={si}
                  total={value.sections.length}
                  sections={value.sections}
                  onChange={updateSection}
                  onMove={(dir) => onChange(moveSection(value, si, si + dir))}
                  onRemove={() => void removeQuizSection(section.id, section.title)}
                />
                {list.length === 0 && <p className={q.hint}>{t('quiz.editorEmpty')}</p>}
                {list.map((question, qi) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    number={++counter}
                    quiz={value}
                    flagged={flaggedQuestions.has(question.id)}
                    onChange={updateQuestion}
                    onDuplicate={() => {
                      const copy = duplicateQuestion(question);
                      const at = value.questions.findIndex((x) => x.id === question.id) + 1;
                      onChange({ ...value, questions: [...value.questions.slice(0, at), copy, ...value.questions.slice(at)] });
                    }}
                    onRemove={() => void removeQuestion(question.id)}
                    onMove={(dir) => stepQuestion(question, dir)}
                    dragProps={{
                      onDragStart: (e) => {
                        dragId.current = question.id;
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', question.id);
                      },
                      onDragEnd: () => {
                        dragId.current = null;
                      },
                    }}
                    dropProps={{ onDragOver: (e) => e.preventDefault(), onDrop: dropOn(section.id, qi) }}
                  />
                ))}
                <Button
                  variant="secondary"
                  className={q.startSelf}
                  onClick={() => {
                    const fresh = blankQuestion(section.id);
                    onChange(normalizeOrder({ ...value, questions: [...value.questions, fresh] }));
                    setFocusId(fresh.id);
                  }}
                >
                  {t('quiz.editorAddQuestion')}
                </Button>
              </section>
            );
          })}

          <Button
            variant="secondary"
            className={q.startSelf}
            disabled={value.sections.length >= QUIZ_MAX_SECTIONS}
            onClick={() => onChange({ ...value, sections: [...value.sections, blankSection()] })}
          >
            {t('quiz.addSection')}
          </Button>
        </>
      )}
    </div>
  );
}
