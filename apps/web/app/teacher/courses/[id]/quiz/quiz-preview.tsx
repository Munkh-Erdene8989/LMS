'use client';

import { t } from '@/lib/i18n';
import type { QuizMedia, QuizQuestion, StoredQuizV2 } from './quiz-types';
import q from './quiz-editor.module.css';

function Media({ media }: { media: QuizMedia | null }) {
  if (!media) return null;
  if (media.kind === 'youtube') {
    return media.videoId ? (
      <iframe
        className={q.previewVideo}
        src={`https://www.youtube-nocookie.com/embed/${media.videoId}`}
        title={t('quiz.mediaYoutube')}
        allowFullScreen
        loading="lazy"
      />
    ) : null;
  }
  return <small className={q.hint}>{t('quiz.mediaImage')}: {media.fileKey || '—'}</small>;
}

function Body({ question }: { question: QuizQuestion }) {
  switch (question.type) {
    case 'single':
    case 'multiple':
      return (
        <div className={q.stack}>
          {question.options.map((o) => (
            <label key={o.id} className={q.inline}>
              <input type={question.type === 'multiple' ? 'checkbox' : 'radio'} disabled checked={question.correctOptionIds.includes(o.id)} readOnly />
              {o.text}
              <Media media={o.media} />
            </label>
          ))}
        </div>
      );
    case 'dropdown':
      return (
        <select className="input" disabled>
          <option>{t('quiz.previewChoose')}</option>
          {question.options.map((o) => (
            <option key={o.id}>{o.text}</option>
          ))}
        </select>
      );
    case 'short':
      return <input className="input" disabled placeholder={t('quiz.previewShort')} />;
    case 'paragraph':
      return <textarea className="input" disabled rows={3} placeholder={t('quiz.previewParagraph')} />;
    case 'scale':
      return (
        <div className={q.inline}>
          <span>{question.minLabel}</span>
          {Array.from({ length: question.max - question.min + 1 }, (_, i) => question.min + i).map((v) => (
            <label key={v} className={q.scaleCell}>
              <input type="radio" disabled checked={question.correctValue === v} readOnly />
              {v}
            </label>
          ))}
          <span>{question.maxLabel}</span>
        </div>
      );
    case 'gridSingle':
    case 'gridMultiple':
      return (
        <div className={q.gridScroll}>
          <table className={q.gridTable}>
            <thead>
              <tr>
                <th />
                {question.columns.map((c) => (
                  <th key={c.id}>{c.text}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {question.rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.text}</th>
                  {question.columns.map((c) => (
                    <td key={c.id}>
                      <input type={question.type === 'gridMultiple' ? 'checkbox' : 'radio'} disabled readOnly checked={(question.correct[r.id] ?? []).includes(c.id)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'date':
      return <input className="input" disabled type={question.includeYear ? 'date' : 'text'} placeholder={question.includeYear ? undefined : 'MM-DD'} />;
    case 'time':
      return <input className="input" disabled type="time" />;
    case 'file':
      return <small className={q.hint}>{t('quiz.previewFile', { n: question.maxFiles, mb: Math.round(question.maxBytes / 1024 / 1024) })}</small>;
  }
}

/** Learner-ийн харагдацын энгийн read-only preview (55-ийн бодит компонент merge болмогц солигдоно). Тэмдэглэсэн = зөв хариу. */
export function QuizPreview({ quiz }: { quiz: StoredQuizV2 }) {
  let n = 0;
  return (
    <div className={q.stack}>
      <p className={q.hint}>{t('quiz.previewHint', { percent: quiz.settings.passPercent })}</p>
      {quiz.sections.map((section, si) => (
        <section key={section.id} className={q.previewSection}>
          <h3>
            {t('quiz.sectionN', { n: si + 1, total: quiz.sections.length })}
            {section.title ? ` — ${section.title}` : ''}
          </h3>
          {section.description && <p>{section.description}</p>}
          <Media media={section.media} />
          {quiz.questions
            .filter((x) => x.sectionId === section.id)
            .map((question) => (
              <div key={question.id} className={q.previewQuestion}>
                <strong>
                  {++n}. {question.text}
                  {question.required && <span aria-label={t('quiz.required')}> *</span>}
                  {quiz.settings.showPoints && <small className={q.hint}> ({t('quiz.pointsN', { n: question.points })})</small>}
                </strong>
                {question.description && <p className={q.hint}>{question.description}</p>}
                <Media media={question.media} />
                <Body question={question} />
              </div>
            ))}
        </section>
      ))}
    </div>
  );
}
