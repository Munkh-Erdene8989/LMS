'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAttemptResult, QuizInProgressView, UploadTicket } from '@lms/shared';
import { api, ApiRequestError, errorText } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { t } from '@/lib/i18n';
import { uploadWithProgress } from '@/lib/upload';
import { Button } from '../ui/button';
import { useToast } from '../ui/toast';
import type { QuizFileUploader } from './question-input';
import { missingRequired, nextStep, questionsOfSection, toAnswerMap, walkPath, type AnswerMap } from './quiz-flow';
import { QuizLessonContext } from './quiz-media';
import { QuizResultView, resultPhase } from './quiz-result';
import { QuizSectionView } from './quiz-section-view';
import {
  fromApiAttempt,
  fromApiInProgress,
  fromApiQuizState,
  type LearnerQuiz,
  type QuizAnswerV2,
  type QuizAttemptV2,
  type QuizStateV2,
} from './quiz-types';
import styles from './quiz.module.css';

const AUTOSAVE_DELAY_MS = 1000;

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/**
 * Learner quiz: эхлэх/үргэлжлүүлэх → section-аар бөглөх (autosave) → илгээх → үр дүн, түүх.
 * API (ticket 50): `POST .../quiz/attempts`, `PATCH .../attempts/:id`, `POST .../attempts/:id/submit`.
 * `onProgress` — lesson дууссан/оноо өөрчлөгдсөн үед sidebar-ыг шинэчлэх.
 */
export function QuizPlayer({
  lessonId,
  quiz,
  initial,
  onProgress,
}: {
  lessonId: string;
  quiz: LearnerQuiz;
  initial: QuizStateV2 | null;
  onProgress?: () => void;
}) {
  const { toast } = useToast();
  const base = `/learning/lessons/${lessonId}/quiz/attempts`;
  const [attempts, setAttempts] = useState<QuizAttemptV2[]>(initial?.attempts ?? []);
  const [active, setActive] = useState<QuizAttemptV2 | null>(null);
  const [shown, setShown] = useState<QuizAttemptV2 | null>(null); // сая илгээсэн (үр дүн)
  const [answers, setAnswers] = useState<AnswerMap>({});
  const [history, setHistory] = useState<string[]>([]);
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answersRef = useRef<AnswerMap>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const activeId = active?.id ?? null;

  const inProgress = attempts.find((a) => a.status === 'IN_PROGRESS') ?? null;
  const submitted = attempts.filter((a) => a.status !== 'IN_PROGRESS');
  const { maxAttempts } = quiz.settings;
  const remaining = maxAttempts === null ? null : Math.max(0, maxAttempts - submitted.length);
  const [best, setBest] = useState<number | null>(initial?.bestScorePercent ?? null);

  /** Хадгалалтыг дарааллаар (давхцуулалгүй) PATCH хийнэ. */
  const save = useCallback(
    (id: string): Promise<void> => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      const run = chain.current.then(async () => {
        setSaveState('saving');
        try {
          await api(`${base}/${id}`, { method: 'PATCH', body: { answers: Object.values(answersRef.current) } });
          setSaveState((s) => (s === 'dirty' ? s : 'saved'));
        } catch (err) {
          setSaveState('error');
          throw err;
        }
      });
      chain.current = run.catch(() => undefined);
      return run;
    },
    [base],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const order = active?.order ?? null;

  function begin(attempt: QuizAttemptV2) {
    const map = toAnswerMap(attempt.answers);
    answersRef.current = map;
    setAnswers(map);
    setActive(attempt);
    setShown(null);
    setInvalid(new Set());
    setSaveState('idle');
    const first = quiz.sections[0]?.id;
    setHistory(first ? [first] : []);
    // Дахин орвол үргэлжлүүлэх: хариулсан замаар хамгийн сүүлийн section руу
    const path = walkPath(quiz, map, attempt.order);
    const answeredSections = path.filter((id) => questionsOfSection(quiz, id, attempt.order).some((q) => map[q.id]));
    const last = answeredSections[answeredSections.length - 1];
    if (last) setHistory(path.slice(0, path.indexOf(last) + 1));
  }

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const a = fromApiInProgress((await api<QuizInProgressView>(base, { method: 'POST', body: {} })).data);
      setAttempts((prev) => (prev.some((x) => x.id === a.id) ? prev : [a, ...prev]));
      begin(a);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function onAnswer(answer: QuizAnswerV2) {
    const next = { ...answersRef.current, [answer.questionId]: answer };
    answersRef.current = next;
    setAnswers(next);
    setSaveState('dirty');
    setInvalid((prev) => {
      if (!prev.has(answer.questionId)) return prev;
      const s = new Set(prev);
      s.delete(answer.questionId);
      return s;
    });
    if (timer.current) clearTimeout(timer.current);
    if (activeId) {
      timer.current = setTimeout(() => {
        save(activeId).catch(() => undefined);
      }, AUTOSAVE_DELAY_MS);
    }
  }

  // Файл асуулт: attempt-ийн upload ticket (private bucket) → signed URL руу PUT
  const uploadFile: QuizFileUploader | undefined = useMemo(
    () =>
      activeId
        ? async (file, questionId, onUploadProgress) => {
            const ticket = (
              await api<UploadTicket>(`/learning/quiz-attempts/${activeId}/file-upload`, {
                method: 'POST',
                body: { questionId, fileName: file.name, size: file.size, contentType: file.type || 'application/octet-stream' },
              })
            ).data;
            await uploadWithProgress(ticket.url, file, onUploadProgress, (s) => t('quiz.fileUploadFailedStatus', { status: s }));
            return { key: ticket.key };
          }
        : undefined,
    [activeId, base],
  );

  const currentId = history[history.length - 1];
  const step = currentId ? nextStep(quiz, currentId, answers, order) : 'submit';
  const isLast = step === 'submit';
  const sectionQuestions = currentId ? questionsOfSection(quiz, currentId, order) : [];
  const pathLen = useMemo(() => walkPath(quiz, answers, order).length, [quiz, answers, order]);

  function validateCurrent(): boolean {
    const missing = missingRequired(sectionQuestions, answers);
    setInvalid(new Set(missing));
    return missing.length === 0;
  }

  function go(direction: 'next' | 'back') {
    setError(null);
    if (direction === 'back') {
      setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
      return;
    }
    if (!validateCurrent()) return;
    if (!isLast) setHistory((h) => [...h, step]);
    if (activeId) save(activeId).catch(() => undefined);
    window.scrollTo({ top: 0 });
  }

  async function submit() {
    if (!active || !validateCurrent()) return;
    setBusy(true);
    setError(null);
    try {
      await save(active.id);
      const res = (await api<QuizAttemptResult>(`${base}/${active.id}/submit`, { method: 'POST', body: {} })).data;
      const done = fromApiAttempt(res.attempt);
      const fresh = fromApiQuizState(res.quiz);
      setAttempts(fresh ? fresh.attempts : (prev) => [done, ...prev.filter((a) => a.id !== done.id)]);
      setBest(res.quiz.bestScorePercent);
      setActive(null);
      setShown(done);
      if (done.status === 'GRADED' && done.passed && resultPhase(done, quiz.settings) === 'scored') toast(t('quiz.passed'));
      onProgress?.();
    } catch (err) {
      // Сервер required/хязгаарыг эцэслэнэ
      if (err instanceof ApiRequestError && err.code === 'REQUIRED_MISSING') setError(t('quiz.requiredError'));
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <QuizLessonContext.Provider value={lessonId}>
    <section className={styles.root}>
      <p className={styles.meta}>
        {t('quiz.passPercent', { percent: quiz.settings.passPercent })}
        {best !== null && ` · ${t('quiz.best', { percent: best })}`}
        {remaining !== null && ` · ${t('quiz.attemptsLeft', { left: remaining, max: maxAttempts ?? 0 })}`}
      </p>

      {active && currentId ? (
        <form
          className={styles.root}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (isLast) void submit();
            else go('next');
          }}
        >
          <p className={styles.meta}>{t('quiz.sectionOf', { current: history.length, total: Math.max(pathLen, history.length) })}</p>
          <QuizSectionView
            quiz={quiz}
            sectionId={currentId}
            answers={answers}
            onAnswer={onAnswer}
            order={order}
            invalidIds={invalid}
            uploadFile={uploadFile}
          />
          {invalid.size > 0 && (
            <p role="alert" className={styles.error}>
              {t('quiz.requiredSummary')}
            </p>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.nav}>
            <Button variant="secondary" disabled={history.length <= 1 || busy} onClick={() => go('back')}>
              {t('quiz.back')}
            </Button>
            <span className={styles.saveState} role="status" aria-live="polite">
              {saveState === 'saving' && t('quiz.saving')}
              {saveState === 'saved' && t('quiz.saved')}
              {saveState === 'error' && t('quiz.saveFailed')}
            </span>
            {isLast ? (
              <Button type="submit" loading={busy} loadingLabel={t('quiz.submitting')}>
                {t('quiz.submit')}
              </Button>
            ) : (
              <Button type="submit" disabled={busy}>
                {t('quiz.next')}
              </Button>
            )}
          </div>
        </form>
      ) : (
        <>
          {shown && <QuizResultView attempt={shown} quiz={quiz} />}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {inProgress ? (
            <div>
              <Button loading={busy} loadingLabel={t('quiz.starting')} onClick={() => begin(inProgress)}>
                {t('quiz.continue')}
              </Button>
            </div>
          ) : remaining === 0 ? (
            <p className={styles.meta} role="status">
              {t('quiz.noAttemptsLeft')}
            </p>
          ) : (
            <div>
              <Button loading={busy} loadingLabel={t('quiz.starting')} onClick={() => void start()}>
                {submitted.length > 0 ? t('quiz.retry') : t('quiz.start')}
              </Button>
            </div>
          )}
        </>
      )}

      {!active && submitted.length > 0 && (
        <div className={styles.attempts}>
          <strong>{t('quiz.attempts')}</strong>
          <ul>
            {submitted.map((a) => (
              <li key={a.id} className={a.passed ? styles.passed : undefined}>
                {formatDate(a.submittedAt ?? a.createdAt)} — {attemptSummary(a, quiz)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
    </QuizLessonContext.Provider>
  );
}

function attemptSummary(a: QuizAttemptV2, quiz: LearnerQuiz): string {
  const phase = resultPhase(a, quiz.settings);
  if (phase === 'review') return t('quiz.pendingReview');
  if (phase === 'unreleased') return t('quiz.scoreSoon');
  return t('quiz.attemptRow', { percent: a.scorePercent ?? 0 });
}
