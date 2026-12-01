import type { LearnerQuiz, QuizAnswerV2, QuizAttemptOrder, QuizQuestion } from './quiz-types';

export type AnswerMap = Record<string, QuizAnswerV2>;

export function toAnswerMap(answers: QuizAnswerV2[]): AnswerMap {
  return Object.fromEntries(answers.map((a) => [a.questionId, a]));
}

/** Асуулт хариулагдсан эсэх (required шалгалт). */
export function isAnswered(q: QuizQuestion, a: QuizAnswerV2 | undefined): boolean {
  if (!a) return false;
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return (a.optionIds?.length ?? 0) > 0;
    case 'short':
    case 'paragraph':
      return (a.text ?? '').trim().length > 0;
    case 'date':
    case 'time':
    case 'scale':
      return a.value !== undefined && a.value !== '';
    case 'gridSingle':
    case 'gridMultiple':
      return q.rows.every((r) => (a.grid?.[r.id]?.length ?? 0) > 0);
    case 'file':
      return (a.fileKeys?.length ?? 0) > 0;
  }
}

/** Section-ий асуултууд; attempt-ийн `order` (холисон) байвал түүгээр. */
export function questionsOfSection(quiz: LearnerQuiz, sectionId: string, order: QuizAttemptOrder | null): QuizQuestion[] {
  const own = quiz.questions.filter((q) => q.sectionId === sectionId);
  const ids = order?.questionIds;
  if (!ids) return own;
  const pos = new Map(ids.map((id, i) => [id, i]));
  return [...own].sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity));
}

/** Сонголтуудыг attempt-ийн `order`-оор. */
export function orderedOptions<T extends { id: string }>(q: QuizQuestion, options: T[], order: QuizAttemptOrder | null): T[] {
  const ids = order?.optionIds?.[q.id];
  if (!ids) return options;
  const pos = new Map(ids.map((id, i) => [id, i]));
  return [...options].sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity));
}

/** Section-ий дараагийн алхам: section id эсвэл 'submit'. Сервер эцэслэнэ — энэ нь зөвхөн харуулалт. */
export function nextStep(quiz: LearnerQuiz, sectionId: string, answers: AnswerMap, order: QuizAttemptOrder | null): string {
  // Section-ий хамгийн сүүлийн (дарааллаар) шилжүүлэгтэй single/dropdown хариулт
  const qs = questionsOfSection(quiz, sectionId, order);
  for (let i = qs.length - 1; i >= 0; i--) {
    const q = qs[i]!;
    if (q.type !== 'single' && q.type !== 'dropdown') continue;
    const picked = answers[q.id]?.optionIds?.[0];
    const goTo = q.options.find((o) => o.id === picked)?.goToSectionId;
    if (goTo) return goTo;
  }
  const idx = quiz.sections.findIndex((s) => s.id === sectionId);
  const section = quiz.sections[idx];
  if (!section) return 'submit';
  if (section.next.kind === 'submit') return 'submit';
  if (section.next.kind === 'section') return section.next.sectionId;
  return quiz.sections[idx + 1]?.id ?? 'submit';
}

/** Хариултаар явах section-ий зам (давталтаас хамгаална). */
export function walkPath(quiz: LearnerQuiz, answers: AnswerMap, order: QuizAttemptOrder | null): string[] {
  const path: string[] = [];
  let cur: string | undefined = quiz.sections[0]?.id;
  while (cur && cur !== 'submit' && !path.includes(cur) && quiz.sections.some((s) => s.id === cur)) {
    path.push(cur);
    cur = nextStep(quiz, cur, answers, order);
  }
  return path;
}

/** Хариулаагүй заавал асуултуудын id. */
export function missingRequired(questions: QuizQuestion[], answers: AnswerMap): string[] {
  return questions.filter((q) => q.required && !isAnswered(q, answers[q.id])).map((q) => q.id);
}
