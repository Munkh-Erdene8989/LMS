/**
 * Quiz v2 (ticket 53): зураг / YouTube / learner файл оруулах асуултын хуваалцсан төрөл ба дүрэм.
 * STUB: `QuizMedia`, `QuizAnswerV2.fileKeys`, `{ type: 'file' }` асуултын нэр/хэлбэр docs/SPEC.md-ийн
 * "Quiz v2" хэсгээс ЯГ авсан. Ticket 49 `quiz.ts`-д бүрэн схемийг оруулахад энэ файлын `QuizMedia`-г
 * тэр рүү нэгтгэнэ (давхардсан export-г устгана).
 */
export type QuizMedia = { kind: 'image'; fileKey: string } | { kind: 'youtube'; videoId: string };

export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * YouTube URL (watch, youtu.be, embed, shorts, live, youtube-nocookie) эсвэл 11 тэмдэгтийн id-аас `videoId` гаргана.
 * Буруу бол `null`. Зөвхөн youtube.com / youtu.be / youtube-nocookie.com хостыг хүлээн авна.
 */
export function parseYouTubeVideoId(input: string): string | null {
  const raw = input.trim();
  if (YOUTUBE_VIDEO_ID_RE.test(raw)) return raw;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null;
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [first, second] = url.pathname.split('/').filter(Boolean);
    if (first === 'watch') id = url.searchParams.get('v');
    else if (first === 'embed' || first === 'shorts' || first === 'live' || first === 'v') id = second ?? null;
  }
  return id && YOUTUBE_VIDEO_ID_RE.test(id) ? id : null;
}

/** Web: cookie-гүй embed. CSP `frame-src` энэ хостыг зөвшөөрнө. */
export function youtubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}

// ---- Асуулт/сонголт/section-ий зураг ---------------------------------------------------

export const QUIZ_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const QUIZ_IMAGE_TYPES: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
export const QUIZ_IMAGE_URL_TTL_SECONDS = 10 * 60;
export const quizImageKeyPrefix = (lessonId: string): string => `lessons/${lessonId}/quiz-media/`;

// ---- Learner файл оруулах асуулт -------------------------------------------------------

export const QUIZ_FILE_MAX_BYTES = 50 * 1024 * 1024;
export const QUIZ_FILE_DEFAULT_BYTES = 10 * 1024 * 1024;
export const QUIZ_FILE_MAX_FILES = 10;

/** `{ type: 'file' }` асуултын хязгаарлалт (SPEC: maxFiles 1–10, allowedMime, maxBytes ≤ 50MB). */
export interface QuizFileLimits {
  maxFiles: number;
  allowedMime: string[];
  maxBytes: number;
}

export const quizAnswerKeyPrefix = (attemptId: string, questionId?: string): string =>
  questionId ? `quiz-answers/${attemptId}/${questionId}/` : `quiz-answers/${attemptId}/`;

/** `allowedMime` нь яг таарах (`application/pdf`) эсвэл бүлгийн (`image/*`) жагсаалт. Хоосон = бүгд. */
export function mimeAllowed(allowedMime: readonly string[], contentType: string): boolean {
  if (allowedMime.length === 0) return true;
  const ct = contentType.toLowerCase().split(';')[0]!.trim();
  return allowedMime.some((m) => {
    const p = m.toLowerCase();
    return p.endsWith('/*') ? ct.startsWith(p.slice(0, -1)) : ct === p;
  });
}
