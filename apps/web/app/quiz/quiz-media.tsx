'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { t } from '@/lib/i18n';
import type { QuizMedia } from './quiz-types';
import styles from './quiz.module.css';

/** Зургийн signed URL татахад хэрэгтэй lesson id (QuizPlayer / builder preview тохируулна). */
export const QuizLessonContext = createContext<string | null>(null);

function useImageUrl(media: QuizMedia | null): string | null {
  const lessonId = useContext(QuizLessonContext);
  const direct = media?.kind === 'image' ? (media.url ?? null) : null;
  const fileKey = media?.kind === 'image' && !media.url ? media.fileKey : null;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!fileKey || !lessonId) return;
    let alive = true;
    api<{ url: string }>(`/learning/lessons/${lessonId}/quiz-media/url?fileKey=${encodeURIComponent(fileKey)}`)
      .then((r) => {
        if (alive) setUrl(r.data.url);
      })
      .catch(() => {
        if (alive) setUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [fileKey, lessonId]);
  return direct ?? url;
}

/**
 * Асуулт / сонголт / section-ий зураг эсвэл YouTube (youtube-nocookie embed).
 * Зураг: `url` өгөгдсөн бол түүгээр, эс бөгөөс `fileKey`-ээр богино хугацаатай signed URL татна (ticket 53).
 */
export function QuizMediaView({ media, alt = '' }: { media: QuizMedia | null; alt?: string }) {
  const imageUrl = useImageUrl(media);
  if (!media) return null;
  if (media.kind === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    return imageUrl ? <img className={styles.image} src={imageUrl} alt={alt} loading="lazy" /> : null;
  }
  return (
    <iframe
      className={styles.video}
      src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(media.videoId)}`}
      title={t('quiz.videoTitle')}
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
      loading="lazy"
    />
  );
}
