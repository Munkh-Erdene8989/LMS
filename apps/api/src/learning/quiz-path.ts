import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Quiz v2 — section-ийн урсгал (branching), shuffle, required шалгалт (ticket 52). ЦЭВЭР функцүүд.
 *
 * Төрлүүдийг `StoredQuizV2` (packages/shared/src/quiz.ts, ticket 49)-ийн ДЭД ХЭЛБЭРЭЭР (structural) зарлав —
 * 49 merge хийгдсэний дараа `StoredQuizV2` шууд эдгээрт таарна, импорт хийх шаардлагагүй.
 */
export type PathSectionNext = { kind: 'next' } | { kind: 'section'; sectionId: string } | { kind: 'submit' };

export interface PathQuestion {
  id: string;
  sectionId: string;
  type: string;
  required: boolean;
  /** single / dropdown / multiple-д байна; `goToSectionId` нь зөвхөн single/dropdown-д. */
  options?: { id: string; goToSectionId?: string | null }[];
  rows?: { id: string }[];
}

export interface PathQuiz {
  settings?: { shuffleQuestions?: boolean; shuffleOptions?: boolean };
  sections: { id: string; next: PathSectionNext }[];
  questions: PathQuestion[];
}

export interface PathAnswer {
  questionId: string;
  optionIds?: string[];
  text?: string;
  value?: unknown;
  grid?: Record<string, string[]>;
  fileKeys?: string[];
}

export class QuizPathError extends Error {
  constructor(
    readonly code: 'UNKNOWN_SECTION' | 'CYCLE' | 'NO_SECTIONS',
    message: string,
  ) {
    super(message);
  }
}

const SUBMIT = 'submit';

/** `section.next` → section id (`null` = илгээх). */
function resolveNext(quiz: PathQuiz, index: number): string | null {
  const next = quiz.sections[index].next;
  if (next.kind === 'submit') return null;
  if (next.kind === 'section') return next.sectionId;
  return index + 1 < quiz.sections.length ? quiz.sections[index + 1].id : null;
}

/** Нэг section-ээс гарах бүх боломжит шилжилт (static шалгалтад). `null` = илгээх. */
function sectionTargets(quiz: PathQuiz, index: number): (string | null)[] {
  const section = quiz.sections[index];
  const out: (string | null)[] = [resolveNext(quiz, index)];
  for (const q of quiz.questions) {
    if (q.sectionId !== section.id || (q.type !== 'single' && q.type !== 'dropdown')) continue;
    for (const o of q.options ?? []) if (o.goToSectionId) out.push(o.goToSectionId === SUBMIT ? null : o.goToSectionId);
  }
  return out;
}

/**
 * Хадгалах үеийн шалгалт: байхгүй sectionId руу заасан `next`/`goToSectionId`, мөн цикл (бүх боломжит
 * шилжилтийг харгалзана — ямар нэг хариултаар давталт үүсэх боломжтой бол алдаа). Хоосон массив = зөв.
 */
export function validateQuizFlow(quiz: PathQuiz): string[] {
  if (quiz.sections.length === 0) return ['NO_SECTIONS'];
  const problems: string[] = [];
  const ids = new Set(quiz.sections.map((s) => s.id));
  const edges = new Map<string, string[]>();
  quiz.sections.forEach((s, i) => {
    const targets: string[] = [];
    for (const t of sectionTargets(quiz, i)) {
      if (t === null) continue;
      if (!ids.has(t)) problems.push(`UNKNOWN_SECTION:${s.id}->${t}`);
      else targets.push(t);
    }
    edges.set(s.id, targets);
  });
  // Цикл: DFS (0 = шинэ, 1 = дамжиж буй, 2 = дууссан)
  const state = new Map<string, 0 | 1 | 2>();
  let cyclic = false;
  const visit = (id: string): void => {
    state.set(id, 1);
    for (const t of edges.get(id) ?? []) {
      const st = state.get(t) ?? 0;
      if (st === 1) cyclic = true;
      else if (st === 0) visit(t);
    }
    state.set(id, 2);
  };
  for (const s of quiz.sections) if ((state.get(s.id) ?? 0) === 0) visit(s.id);
  if (cyclic) problems.push('CYCLE');
  return problems;
}

/**
 * Section-ээс гарах шилжилт: section-ий single/dropdown асуултуудаас хариулт нь `goToSectionId` бүхий
 * сонголт бол — асуултын дарааллаар хамгийн СҮҮЛИЙНХ (хариултад цаг байхгүй тул "сүүлд хариулсан" =
 * section доторх хамгийн хойно байрлах шилжүүлэгч асуулт). Үгүй бол `section.next`.
 */
function nextSectionId(quiz: PathQuiz, index: number, byQuestion: Map<string, PathAnswer>): string | null {
  const section = quiz.sections[index];
  let jump: string | null | undefined;
  for (const q of quiz.questions) {
    if (q.sectionId !== section.id || (q.type !== 'single' && q.type !== 'dropdown')) continue;
    const picked = byQuestion.get(q.id)?.optionIds?.[0];
    if (!picked) continue;
    const goTo = q.options?.find((o) => o.id === picked)?.goToSectionId;
    if (goTo) jump = goTo === SUBMIT ? null : goTo;
  }
  return jump === undefined ? resolveNext(quiz, index) : jump;
}

export interface VisitedPath {
  sectionIds: string[];
  /** Үзсэн section-уудын асуултууд (quiz-ийн дарааллаар) → `scoreQuizV2`-ийн `visitedQuestionIds`. */
  visitedQuestionIds: string[];
}

/**
 * Эхний section-оос эхэлж хариултаар замыг тодорхойлно; `submit` (эсвэл сүүлийн section-ий `next`) хүрэхэд
 * зогсоно. Байхгүй section эсвэл давталт → QuizPathError (хадгалахад аль хэдийн хаагдсан байх ёстой).
 */
export function computeVisitedPath(quiz: PathQuiz, answers: PathAnswer[]): VisitedPath {
  if (quiz.sections.length === 0) throw new QuizPathError('NO_SECTIONS', 'Quiz-д section байхгүй.');
  const byQuestion = new Map(answers.map((a) => [a.questionId, a]));
  const indexById = new Map(quiz.sections.map((s, i) => [s.id, i]));
  const sectionIds: string[] = [];
  const seen = new Set<string>();
  let index: number | undefined = 0;
  while (index !== undefined) {
    const id = quiz.sections[index].id;
    if (seen.has(id)) throw new QuizPathError('CYCLE', `Section давтагдаж байна: ${id}`);
    seen.add(id);
    sectionIds.push(id);
    const target = nextSectionId(quiz, index, byQuestion);
    if (target === null) break;
    index = indexById.get(target);
    if (index === undefined) throw new QuizPathError('UNKNOWN_SECTION', `Байхгүй section: ${target}`);
  }
  const visited = new Set(sectionIds);
  return {
    sectionIds,
    visitedQuestionIds: quiz.questions.filter((q) => visited.has(q.sectionId)).map((q) => q.id),
  };
}

// ---------------------------------------------------------------- shuffle

export interface AttemptOrder {
  /** Section бүрийн асуултын дараалал (section-ий дараалал өөрчлөгдөхгүй). */
  sections: { sectionId: string; questionIds: string[] }[];
  /** Сонголттой асуулт бүрийн сонголтын дараалал (single/dropdown/multiple). Grid мөр/баганад хамаарахгүй. */
  optionOrder: Record<string, string[]>;
}

function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

/** mulberry32 */
function rng(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const OPTION_TYPES = new Set(['single', 'dropdown', 'multiple']);

/**
 * Attempt эхлэхэд дараалал үүсгэнэ. Ижил quiz + ижил `seed` → ижил үр дүн (section/асуулт бүр өөрийн
 * дэд-seed-тэй тул нэгийг нэмэх/хасах нь бусдын дарааллыг хөдөлгөхгүй). Shuffle унтраалттай бол анхны дараалал.
 */
export function buildAttemptOrder(quiz: PathQuiz, seed: string): AttemptOrder {
  const shuffleQ = quiz.settings?.shuffleQuestions === true;
  const shuffleO = quiz.settings?.shuffleOptions === true;
  const sections = quiz.sections.map((s) => {
    const ids = quiz.questions.filter((q) => q.sectionId === s.id).map((q) => q.id);
    return { sectionId: s.id, questionIds: shuffleQ ? shuffled(ids, rng(`${seed}|q|${s.id}`)) : ids };
  });
  const optionOrder: Record<string, string[]> = {};
  for (const q of quiz.questions) {
    if (!OPTION_TYPES.has(q.type) || !q.options) continue;
    const ids = q.options.map((o) => o.id);
    optionOrder[q.id] = shuffleO ? shuffled(ids, rng(`${seed}|o|${q.id}`)) : ids;
  }
  return { sections, optionOrder };
}

// ---------------------------------------------------------------- required

/** Хариулт "өгөгдсөн" эсэх (хоосон мөр/массив/сонгоогүй grid мөр = өгөөгүй). */
export function isAnswered(q: PathQuestion, a: PathAnswer | undefined): boolean {
  if (!a) return false;
  switch (q.type) {
    case 'single':
    case 'dropdown':
    case 'multiple':
      return (a.optionIds?.length ?? 0) > 0;
    case 'short':
    case 'paragraph':
      return (a.text ?? '').trim().length > 0;
    case 'gridSingle':
    case 'gridMultiple':
      // Google Form: required grid-д мөр бүр хариулагдсан байх ёстой
      return (q.rows ?? []).every((r) => (a.grid?.[r.id]?.length ?? 0) > 0);
    case 'file':
      return (a.fileKeys?.length ?? 0) > 0;
    default: // scale, date, time
      return a.value !== undefined && a.value !== null && a.value !== '';
  }
}

/**
 * Заавал (`required`) боловч хариулаагүй асуултуудын id. `scope` — шалгах асуултууд (section шилжихэд тухайн
 * section-ий, илгээхэд `computeVisitedPath(...).visitedQuestionIds`); үзээгүй section-ий асуулт хэзээ ч орохгүй.
 */
export function findMissingRequired(quiz: PathQuiz, answers: PathAnswer[], scope: string[]): string[] {
  const inScope = new Set(scope);
  const byQuestion = new Map(answers.map((a) => [a.questionId, a]));
  return quiz.questions
    .filter((q) => q.required && inScope.has(q.id) && !isAnswered(q, byQuestion.get(q.id)))
    .map((q) => q.id);
}

/** API 400 `REQUIRED_MISSING` (илгээх / дараагийн section руу шилжих). */
export class RequiredMissingError extends HttpException {
  constructor(readonly questionIds: string[]) {
    super({ code: 'REQUIRED_MISSING', message: 'Заавал бөглөх асуултад хариулаагүй байна.', questionIds }, HttpStatus.BAD_REQUEST);
  }
}

export function assertRequiredAnswered(quiz: PathQuiz, answers: PathAnswer[], scope: string[]): void {
  const missing = findMissingRequired(quiz, answers, scope);
  if (missing.length > 0) throw new RequiredMissingError(missing);
}
