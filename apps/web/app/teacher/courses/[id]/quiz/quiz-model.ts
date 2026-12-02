import type { LessonContent } from '@lms/shared';
import {
  QUIZ_DEFAULT_FILE_BYTES,
  QUIZ_MAX_ACCEPTED,
  type BranchOption,
  type ChoiceOption,
  type GridItem,
  type QuizQuestion,
  type QuizQuestionType,
  type QuizSection,
  type StoredQuizV2,
} from './quiz-types';

export const newId = (): string => crypto.randomUUID();

export const defaultSettings = (): StoredQuizV2['settings'] => ({
  passPercent: 70,
  maxAttempts: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  releaseMode: 'immediate',
  showMissed: true,
  showCorrect: 'afterPass',
  showPoints: true,
});

export const blankSection = (id: string = newId()): QuizSection => ({ id, title: '', description: '', media: null, next: { kind: 'next' } });

export const emptyQuiz = (): StoredQuizV2 => ({ version: 2, settings: defaultSettings(), sections: [blankSection()], questions: [] });

const choice = (): ChoiceOption => ({ id: newId(), text: '', media: null });
const branch = (): BranchOption => ({ ...choice(), goToSectionId: null });
const item = (): GridItem => ({ id: newId(), text: '' });

const isChoice = (t: QuizQuestionType) => t === 'single' || t === 'dropdown' || t === 'multiple';
const isGrid = (t: QuizQuestionType) => t === 'gridSingle' || t === 'gridMultiple';

/** Төрөл бүрийн анхны төрөл-тусгай талбарууд. */
function typeFields(type: QuizQuestionType): Record<string, unknown> {
  switch (type) {
    case 'single':
    case 'dropdown':
      return { type, options: [branch(), branch()], correctOptionIds: [] };
    case 'multiple':
      return { type, options: [choice(), choice()], correctOptionIds: [] };
    case 'short':
      return { type, acceptedAnswers: [], numericTolerance: null, gradingMode: 'auto' };
    case 'paragraph':
      return { type, maxLength: 2000 };
    case 'scale':
      return { type, min: 1, max: 5, minLabel: '', maxLabel: '', correctValue: null };
    case 'gridSingle':
    case 'gridMultiple':
      return { type, rows: [item(), item()], columns: [item(), item()], correct: {} };
    case 'date':
      return { type, includeYear: true, correctValue: null };
    case 'time':
      return { type, correctValue: null };
    case 'file':
      return { type, maxFiles: 1, allowedMime: [], maxBytes: QUIZ_DEFAULT_FILE_BYTES };
  }
}

export function blankQuestion(sectionId: string, type: QuizQuestionType = 'single'): QuizQuestion {
  return {
    id: newId(),
    sectionId,
    text: '',
    description: '',
    required: false,
    points: type === 'paragraph' || type === 'file' ? 0 : 1,
    media: null,
    feedback: { correct: '', incorrect: '' },
    ...typeFields(type),
  } as QuizQuestion;
}

/** Төрөл солих: сонголт/мөр/баганыг боломжтой үед хадгална, үгүй бол төрлийн анхны утга. */
export function changeType(q: QuizQuestion, type: QuizQuestionType): QuizQuestion {
  if (q.type === type) return q;
  const { id, sectionId, text, description, required, points, media, feedback } = q;
  const base = { id, sectionId, text, description, required, points, media, feedback };
  if ((q.type === 'single' || q.type === 'dropdown' || q.type === 'multiple') && isChoice(type)) {
    const options: ChoiceOption[] = q.options;
    return {
      ...base,
      type,
      options: type === 'multiple' ? options.map((o) => ({ id: o.id, text: o.text, media: o.media })) : options.map((o) => ({ goToSectionId: null, ...o })),
      correctOptionIds: type === 'multiple' ? q.correctOptionIds : q.correctOptionIds.slice(0, 1),
    } as QuizQuestion;
  }
  if ((q.type === 'gridSingle' || q.type === 'gridMultiple') && isGrid(type)) {
    const correct = type === 'gridSingle' ? Object.fromEntries(Object.entries(q.correct).map(([r, c]) => [r, c.slice(0, 1)])) : q.correct;
    return { ...base, type, rows: q.rows, columns: q.columns, correct } as QuizQuestion;
  }
  return { ...base, ...typeFields(type) } as QuizQuestion;
}

/** Хуулбар: шинэ id (асуулт, сонголт, мөр, багана), зөв хариултын лавлагааг дагуулна. */
export function duplicateQuestion(q: QuizQuestion): QuizQuestion {
  const id = newId();
  if (q.type === 'single' || q.type === 'dropdown' || q.type === 'multiple') {
    const map = new Map(q.options.map((o) => [o.id, newId()]));
    return {
      ...q,
      id,
      options: q.options.map((o) => ({ ...o, id: map.get(o.id)! })),
      correctOptionIds: q.correctOptionIds.map((x) => map.get(x)!),
    } as QuizQuestion;
  }
  if (q.type === 'gridSingle' || q.type === 'gridMultiple') {
    const rm = new Map(q.rows.map((r) => [r.id, newId()]));
    const cm = new Map(q.columns.map((c) => [c.id, newId()]));
    return {
      ...q,
      id,
      rows: q.rows.map((r) => ({ ...r, id: rm.get(r.id)! })),
      columns: q.columns.map((c) => ({ ...c, id: cm.get(c.id)! })),
      correct: Object.fromEntries(Object.entries(q.correct).map(([r, cs]) => [rm.get(r) ?? r, cs.map((c) => cm.get(c) ?? c)])),
    };
  }
  return { ...q, id } as QuizQuestion;
}

/** Асуултыг section-ий дарааллаар (SPEC: "section-ий дарааллаар") эрэмбэлсэн хэвээр байлгана. */
export function normalizeOrder(quiz: StoredQuizV2): StoredQuizV2 {
  const rank = new Map(quiz.sections.map((s, i) => [s.id, i]));
  const questions = quiz.questions
    .map((q, i) => [q, i] as const)
    .sort((a, b) => (rank.get(a[0].sectionId) ?? 0) - (rank.get(b[0].sectionId) ?? 0) || a[1] - b[1])
    .map(([q]) => q);
  return { ...quiz, questions };
}

/** Асуултыг `targetSectionId` section-д, тухайн section доторх `index` байрлалд шилжүүлнэ. */
export function moveQuestion(quiz: StoredQuizV2, questionId: string, targetSectionId: string, index: number): StoredQuizV2 {
  const q = quiz.questions.find((x) => x.id === questionId);
  if (!q) return quiz;
  const rest = quiz.questions.filter((x) => x.id !== questionId);
  const inTarget = rest.filter((x) => x.sectionId === targetSectionId);
  const moved = { ...q, sectionId: targetSectionId } as QuizQuestion;
  const before = inTarget[index];
  const last = inTarget[inTarget.length - 1];
  const at = before ? rest.indexOf(before) : last ? rest.indexOf(last) + 1 : rest.length;
  rest.splice(at, 0, moved);
  return normalizeOrder({ ...quiz, questions: rest });
}

export function moveSection(quiz: StoredQuizV2, from: number, to: number): StoredQuizV2 {
  if (to < 0 || to >= quiz.sections.length || from === to) return quiz;
  const sections = [...quiz.sections];
  const [s] = sections.splice(from, 1);
  sections.splice(to, 0, s!);
  return normalizeOrder({ ...quiz, sections });
}

/** Section устгах: асуултууд өмнөх (эсвэл эхний) section-д шилжинэ; ишлэлүүд цэвэрлэгдэнэ. */
export function removeSection(quiz: StoredQuizV2, sectionId: string): StoredQuizV2 {
  if (quiz.sections.length <= 1) return quiz;
  const i = quiz.sections.findIndex((s) => s.id === sectionId);
  const fallback = quiz.sections[i > 0 ? i - 1 : 1]!.id;
  const sections = quiz.sections
    .filter((s) => s.id !== sectionId)
    .map((s) => (s.next.kind === 'section' && s.next.sectionId === sectionId ? { ...s, next: { kind: 'next' as const } } : s));
  const questions = quiz.questions.map((q) => {
    const moved = q.sectionId === sectionId ? { ...q, sectionId: fallback } : q;
    if (moved.type === 'single' || moved.type === 'dropdown') {
      return { ...moved, options: moved.options.map((o) => (o.goToSectionId === sectionId ? { ...o, goToSectionId: null } : o)) };
    }
    return moved;
  }) as QuizQuestion[];
  return normalizeOrder({ ...quiz, sections, questions });
}

export interface QuizProblem {
  sectionId?: string;
  questionId?: string;
  key: string;
  params?: Record<string, string | number>;
}

/** Хадгалахаас өмнөх анхааруулга (блоклохгүй, харуулна). 49-ийн shared `problems()` ирвэл түүгээр солино. */
export function problems(quiz: StoredQuizV2): QuizProblem[] {
  const out: QuizProblem[] = [];
  const ids = new Set(quiz.sections.map((s) => s.id));
  quiz.sections.forEach((s, si) => {
    if (s.next.kind === 'section') {
      const target = s.next.sectionId;
      if (!ids.has(target)) out.push({ sectionId: s.id, key: 'quiz.problem.badTarget' });
      else if (quiz.sections.findIndex((x) => x.id === target) <= si) out.push({ sectionId: s.id, key: 'quiz.problem.backwardTarget' });
    }
    if (!quiz.questions.some((q) => q.sectionId === s.id)) out.push({ sectionId: s.id, key: 'quiz.problem.emptySection', params: { n: si + 1 } });
  });
  quiz.questions.forEach((q, qi) => {
    const add = (key: string) => out.push({ questionId: q.id, key, params: { n: qi + 1 } });
    if (!q.text.trim()) add('quiz.problem.noText');
    if (!ids.has(q.sectionId)) add('quiz.problem.badSection');
    if (q.type === 'single' || q.type === 'dropdown' || q.type === 'multiple') {
      if (q.options.length < 2) add('quiz.problem.fewOptions');
      if (q.options.some((o) => !o.text.trim() && !o.media)) add('quiz.problem.emptyOption');
      if (q.points > 0 && q.correctOptionIds.length === 0) add('quiz.problem.noCorrect');
    }
    if (q.type === 'single' || q.type === 'dropdown') {
      if (q.options.some((o) => o.goToSectionId && o.goToSectionId !== 'submit' && !ids.has(o.goToSectionId))) add('quiz.problem.badTarget');
    }
    if (q.type === 'short') {
      if (q.gradingMode !== 'manual' && q.points > 0 && q.acceptedAnswers.length === 0) add('quiz.problem.noAccepted');
      if (q.acceptedAnswers.length > QUIZ_MAX_ACCEPTED) add('quiz.problem.tooManyAccepted');
    }
    if (q.type === 'scale' && q.correctValue !== null && (q.correctValue < q.min || q.correctValue > q.max)) add('quiz.problem.scaleRange');
    if (q.type === 'gridSingle' || q.type === 'gridMultiple') {
      if (q.rows.length === 0 || q.columns.length === 0) add('quiz.problem.gridEmpty');
      if (q.rows.some((r) => !r.text.trim()) || q.columns.some((c) => !c.text.trim())) add('quiz.problem.gridBlank');
      if (q.points > 0 && q.rows.some((r) => !q.correct[r.id]?.length)) add('quiz.problem.gridNoCorrect');
    }
  });
  if (quiz.questions.length > 0 && quiz.questions.every((q) => q.points === 0)) out.push({ key: 'quiz.problem.noPoints' });
  return out;
}

/**
 * Одоогийн API-ийн quiz view (v1 `multiple: boolean`, answerKey-тэй) эсвэл v2-г засварлах `StoredQuizV2` болгоно.
 * API v2 хэлбэрийг шууд (`version: 2`) өгвөл хэвээр нь авна.
 */
export function quizV2From(content: LessonContent): StoredQuizV2 {
  const c = content as unknown as { type?: string; version?: number; passPercent?: number; answerKey?: Record<string, string[]>; questions?: unknown[] };
  const wrapped = (content as unknown as { quiz?: { version?: number } }).quiz;
  if (wrapped?.version === 2) return wrapped as unknown as StoredQuizV2;
  if (c.version === 2) return content as unknown as StoredQuizV2;
  if (c.type !== 'QUIZ') return emptyQuiz();
  const section = blankSection('section-1');
  const questions = (c.questions ?? []).map((raw) => {
    const q = raw as { id: string; text: string; multiple: boolean; options: { id: string; text: string }[] };
    return {
      ...blankQuestion(section.id, q.multiple ? 'multiple' : 'single'),
      id: q.id,
      text: q.text,
      options: q.options.map((o) => ({ id: o.id, text: o.text, media: null, ...(q.multiple ? {} : { goToSectionId: null }) })),
      correctOptionIds: c.answerKey?.[q.id] ?? [],
    } as QuizQuestion;
  });
  return { version: 2, settings: { ...defaultSettings(), passPercent: c.passPercent ?? 70 }, sections: [section], questions };
}
