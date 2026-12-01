'use client';

import { t } from '@/lib/i18n';
import { QuestionInput, type QuizFileUploader } from './question-input';
import { questionsOfSection, type AnswerMap } from './quiz-flow';
import { QuizMediaView } from './quiz-media';
import type { LearnerQuiz, QuizAnswerV2, QuizAttemptOrder } from './quiz-types';
import styles from './quiz.module.css';

/**
 * Нэг section-ий харагдац: гарчиг, тайлбар, media, асуултууд (+ required анхааруулга).
 * Learner player ба багшийн builder preview (ticket 54) хоёулаа ашиглана — API-гүй, controlled.
 */
export function QuizSectionView({
  quiz,
  sectionId,
  answers,
  onAnswer,
  order = null,
  invalidIds,
  disabled,
  uploadFile,
}: {
  quiz: LearnerQuiz;
  sectionId: string;
  answers: AnswerMap;
  onAnswer: (answer: QuizAnswerV2) => void;
  order?: QuizAttemptOrder | null;
  /** Заавал хариулах ёстой ч хариулаагүй асуултын id-ууд (улаанаар тэмдэглэнэ) */
  invalidIds?: ReadonlySet<string>;
  disabled?: boolean;
  uploadFile?: QuizFileUploader;
}) {
  const section = quiz.sections.find((s) => s.id === sectionId);
  if (!section) return null;
  const questions = questionsOfSection(quiz, sectionId, order);
  return (
    <section className={styles.section} aria-label={section.title || undefined}>
      {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
      {section.description && <p className={styles.qDesc}>{section.description}</p>}
      <QuizMediaView media={section.media} alt={section.title} />
      {questions.map((q, i) => {
        const invalid = invalidIds?.has(q.id) ?? false;
        return (
          <fieldset key={q.id} className={styles.question} data-invalid={invalid} aria-invalid={invalid || undefined}>
            <legend className={styles.qHead}>
              <span className={styles.qText}>
                {i + 1}. {q.text}
                {q.required && (
                  <span className={styles.required} aria-label={t('quiz.requiredLabel')}>
                    *
                  </span>
                )}
                {quiz.settings.showPoints && q.points > 0 && <span className={styles.points}> · {t('quiz.points', { points: q.points })}</span>}
              </span>
            </legend>
            {q.description && <p className={styles.qDesc}>{q.description}</p>}
            <QuizMediaView media={q.media} alt={q.text} />
            <QuestionInput question={q} answer={answers[q.id]} onChange={onAnswer} order={order} disabled={disabled} uploadFile={uploadFile} />
            {invalid && (
              <p role="alert" className={styles.invalidMsg}>
                {t('quiz.requiredError')}
              </p>
            )}
          </fieldset>
        );
      })}
    </section>
  );
}
