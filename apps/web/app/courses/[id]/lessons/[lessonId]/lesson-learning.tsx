'use client';

import { useEffect, useState } from 'react';
import {
  type LessonLearningState,
  type LessonProgressView,
  type LessonType,
} from '@lms/shared';
import { api, ApiRequestError, errorText } from '@/lib/client-api';
import { t } from '@/lib/i18n';
import { CheckIcon } from '../../../../learning/icons';
import { Button, LinkButton } from '../../../../ui/button';
import { useToast } from '../../../../ui/toast';
import { QuizPlayer } from '../../../../quiz/quiz-player';
import type { LearnerQuiz, QuizStateV2 } from '../../../../quiz/quiz-types';
import { AssignmentPanel } from './assignment-ui';
import { LESSON_PROGRESS_EVENT } from './lesson-frame';
import styles from './lesson.module.css';

/** Sidebar / дээд мөрийн ахицыг дахин уншуулна. */
const notifyProgress = () => window.dispatchEvent(new Event(LESSON_PROGRESS_EVENT));

/**
 * Хичээлийн явц: нээхэд "сүүлд үзсэн" бүртгэнэ, текст/PDF-д "Дууслаа" товч, quiz бөглөх, даалгавар илгээх.
 * Видеоны үзсэн хувийг тоглуулагч (`VideoPlayer`) өөрөө илгээнэ — энд зөвхөн дууссан эсэх.
 * Нэвтрээгүй (зөвхөн preview) үед явц бичигдэхгүй — нэвтрэх линк.
 */
export function LessonLearning({
  lessonId,
  type,
  quiz,
  loginHref,
}: {
  lessonId: string;
  type: LessonType;
  quiz: LearnerQuiz | null;
  loginHref: string;
}) {
  const [state, setState] = useState<LessonLearningState | null>(null);
  const [guest, setGuest] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // "Сүүлд үзсэн" бүртгэл нь туслах үйлдэл: нэвтрээгүй (401) биш бол алдааг үл тооно, төлөвийг үргэлжлүүлэн уншина.
    api<LessonProgressView>(`/learning/lessons/${lessonId}/progress`, {
      method: 'POST',
      body: {},
    })
      .catch((err: unknown) => {
        if (err instanceof ApiRequestError && err.status === 401) throw err;
      })
      .then(() => api<LessonLearningState>(`/learning/lessons/${lessonId}`))
      .then((r) => alive && setState(r.data))
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiRequestError && err.status === 401) setGuest(true);
        else setError(errorText(err));
      });
    return () => {
      alive = false;
    };
  }, [lessonId]);

  if (guest) {
    return (
      <div className={styles.guest}>
        <span>{t('learningUi.guestHint')}</span>
        <LinkButton href={loginHref} size="sm">
          {t('home.login')}
        </LinkButton>
      </div>
    );
  }
  if (error) {
    return (
      <p role="alert" className={styles.error}>
        {error}
      </p>
    );
  }
  if (!state) return null;

  if (type === 'QUIZ' && quiz) {
    return <QuizPlayer lessonId={lessonId} quiz={quiz} initial={state.quiz as unknown as QuizStateV2 | null} onProgress={notifyProgress} />;
  }
  if (type === 'ASSIGNMENT' && state.assignment) {
    // Анхны илгээлтээр lesson дуусна — төлөвийг панель өөрөө харуулна
    return <AssignmentPanel lessonId={lessonId} initial={state.assignment} />;
  }
  if (type === 'TEXT' || type === 'PDF') {
    return <CompleteButton lessonId={lessonId} progress={state.progress} />;
  }
  if (type === 'VIDEO' && state.progress.completed) {
    return <DoneMark />;
  }
  return null;
}

function DoneMark() {
  return (
    <p className={styles.done}>
      <CheckIcon />
      {t('learning.completed')}
    </p>
  );
}

function CompleteButton({ lessonId, progress: initial }: { lessonId: string; progress: LessonProgressView }) {
  const { toast } = useToast();
  const [progress, setProgress] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (progress.completed) return <DoneMark />;

  async function complete() {
    setBusy(true);
    setError(null);
    try {
      setProgress((await api<LessonProgressView>(`/learning/lessons/${lessonId}/complete`, { method: 'POST' })).data);
      toast(t('learning.markedComplete'));
      notifyProgress();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.learning}>
      <div>
        <Button loading={busy} loadingLabel={t('learningUi.saving')} onClick={() => void complete()}>
          {t('learning.markComplete')}
        </Button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
