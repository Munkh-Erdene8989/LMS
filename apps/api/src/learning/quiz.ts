import { randomInt } from 'node:crypto';
import { isValidQuizDate, type QuizAnswerV2, type QuizAttemptOrder, type QuizQuestion, type StoredQuizV2 } from '@lms/shared';
/** Хуучин (v1) хадгалах хэлбэр — migration-аас өмнөх мөрүүдэд. */
interface StoredQuiz {
  passPercent: number;
  questions: { id: string; text: string; multiple: boolean; options: { id: string; text: string }[]; correctOptionIds: string[] }[];
}

/**
 * `lessons.content`-ийг v2 хэлбэрээр. Ticket 49-ийн data migration бүх quiz-ийг v2 болгосны дараа
 * v1 салбар хэрэггүй болно (хуучин `multiple: boolean` → `single` / `multiple`, 1 section, 1 оноо).
 */
export function asQuizV2(content: unknown): StoredQuizV2 {
  const c = content as { version?: number };
  if (c && c.version === 2) return content as StoredQuizV2;
  const v1 = content as StoredQuiz;
  const sectionId = 'section-1';
  return {
    version: 2,
    settings: {
      passPercent: v1.passPercent ?? 0,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      releaseMode: 'immediate',
      showMissed: true,
      showCorrect: 'never',
      showPoints: true,
    },
    sections: [{ id: sectionId, title: '', description: '', media: null, next: { kind: 'submit' } }],
    questions: (v1.questions ?? []).map((q): QuizQuestion => {
      const base = {
        id: q.id,
        sectionId,
        text: q.text,
        description: '',
        required: false,
        points: 1,
        media: null,
        feedback: { correct: '', incorrect: '' },
      };
      return q.multiple
        ? { ...base, type: 'multiple', options: q.options.map((o) => ({ ...o, media: null })), correctOptionIds: q.correctOptionIds }
        : { ...base, type: 'single', options: q.options.map((o) => ({ ...o, media: null, goToSectionId: null })), correctOptionIds: q.correctOptionIds };
    }),
  };
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const noValue = (a: QuizAnswerV2): boolean => a.value === undefined || a.value === '';

/** Шугаман хэмжүүр: бүхэл тоо, min–max дотор. */
function validScale(v: string, min: number, max: number): boolean {
  if (!/^\d{1,2}$/.test(v.trim())) return false;
  const n = Number(v);
  return n >= min && n <= max;
}

/** Бодит хуанлийн огноо; жилгүй асуултад `YYYY-MM-DD` ирвэл `MM-DD`-ээр шалгана. */
function validDate(v: string, includeYear: boolean): boolean {
  if (includeYear) return isValidQuizDate(v, true);
  return isValidQuizDate(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.slice(5) : v, false);
}

/** Нэг хариулт асуултын төрөлд таарах эсэх (зөв/буруу биш, зөвхөн хэлбэр). */
export function isValidAnswer(q: QuizQuestion, a: QuizAnswerV2): boolean {
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple': {
      const ids = a.optionIds ?? [];
      const valid = new Set(q.options.map((o) => o.id));
      return new Set(ids).size === ids.length && ids.every((id) => valid.has(id)) && (q.type === 'multiple' || ids.length <= 1);
    }
    case 'short':
      return a.text === undefined || a.text.length <= 1000;
    case 'paragraph':
      return a.text === undefined || a.text.length <= q.maxLength;
    // `value` string хэлбэрээр ирнэ (controller String болгоно); '' = хариулаагүй
    case 'scale':
      return noValue(a) || validScale(String(a.value), q.min, q.max);
    case 'date':
      return noValue(a) || validDate(String(a.value), q.includeYear);
    case 'time':
      return noValue(a) || TIME_RE.test(String(a.value));
    case 'gridSingle':
    case 'gridMultiple': {
      const rows = new Set(q.rows.map((r) => r.id));
      const cols = new Set(q.columns.map((c) => c.id));
      return Object.entries(a.grid ?? {}).every(
        ([row, picked]) =>
          rows.has(row) && new Set(picked).size === picked.length && picked.every((c) => cols.has(c)) && (q.type === 'gridMultiple' || picked.length <= 1),
      );
    }
    case 'file':
      return (a.fileKeys?.length ?? 0) <= q.maxFiles;
  }
}

/** Байхгүй асуулт, давхардал, төрөлд таарахгүй хариулт байвал `false`. */
export function answersMatchQuiz(quiz: StoredQuizV2, answers: QuizAnswerV2[]): boolean {
  const byId = new Map(quiz.questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  for (const a of answers) {
    const q = byId.get(a.questionId);
    if (!q || seen.has(a.questionId) || !isValidAnswer(q, a)) return false;
    seen.add(a.questionId);
  }
  return true;
}

export function hasAnswer(a: QuizAnswerV2 | undefined): boolean {
  if (!a) return false;
  return (
    (a.optionIds?.length ?? 0) > 0 ||
    (a.text ?? '').trim() !== '' ||
    (a.value !== undefined && a.value !== '') ||
    Object.values(a.grid ?? {}).some((c) => c.length > 0) ||
    (a.fileKeys?.length ?? 0) > 0
  );
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Эхлэх үед холих: асуулт section дотроо, сонголт асуулт дотроо. Холихгүй бол null. */
export function buildOrder(quiz: StoredQuizV2): QuizAttemptOrder | null {
  const { shuffleQuestions, shuffleOptions } = quiz.settings;
  if (!shuffleQuestions && !shuffleOptions) return null;
  const questionIds = quiz.sections.flatMap((s) => {
    const ids = quiz.questions.filter((q) => q.sectionId === s.id).map((q) => q.id);
    return shuffleQuestions ? shuffle(ids) : ids;
  });
  const optionIds: Record<string, string[]> = {};
  if (shuffleOptions) {
    for (const q of quiz.questions) {
      if (q.type === 'single' || q.type === 'dropdown' || q.type === 'multiple') optionIds[q.id] = shuffle(q.options.map((o) => o.id));
    }
  }
  return { questionIds, optionIds };
}

/** Заавал (`required`) хариулах ёстой боловч хоосон үлдсэн, үзсэн замын асуултууд (илгээх үед 52/51 шалгана). */
export function unansweredRequired(quiz: StoredQuizV2, answers: QuizAnswerV2[], visitedQuestionIds?: Iterable<string>): string[] {
  const visited = visitedQuestionIds ? new Set(visitedQuestionIds) : null;
  const given = new Map(answers.map((a) => [a.questionId, a]));
  return quiz.questions.filter((q) => q.required && (!visited || visited.has(q.id)) && !isAnswered(q, given.get(q.id))).map((q) => q.id);
}

function isAnswered(q: QuizQuestion, a: QuizAnswerV2 | undefined): boolean {
  if (!a) return false;
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return (a.optionIds?.length ?? 0) > 0;
    case 'short':
    case 'paragraph':
      return (a.text ?? '').trim().length > 0;
    case 'scale':
    case 'date':
    case 'time':
      return (a.value ?? '').trim().length > 0;
    case 'gridSingle':
    case 'gridMultiple':
      // Google Form-тай адил: заавал grid бол мөр бүрт хариулт шаардана.
      return q.rows.every((r) => (a.grid?.[r.id]?.length ?? 0) > 0);
    case 'file':
      return (a.fileKeys?.length ?? 0) > 0;
  }
}

