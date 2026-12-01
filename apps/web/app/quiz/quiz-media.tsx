import { t } from '@/lib/i18n';
import type { QuizMedia } from './quiz-types';
import styles from './quiz.module.css';

/**
 * Асуулт / сонголт / section-ий зураг эсвэл YouTube (youtube-nocookie embed).
 * Зургийн `url` — API-аас өгсөн богино хугацаатай signed URL (ticket 53). 54 (builder preview) дахин ашиглана.
 */
export function QuizMediaView({ media, alt = '' }: { media: QuizMedia | null; alt?: string }) {
  if (!media) return null;
  if (media.kind === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    return media.url ? <img className={styles.image} src={media.url} alt={alt} loading="lazy" /> : null;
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
