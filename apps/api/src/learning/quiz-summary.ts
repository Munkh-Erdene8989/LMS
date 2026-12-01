import { QUIZ_SUMMARY_TOP_ANSWERS, type QuizQuestionSummary } from '@lms/shared';

/**
 * Багшийн "Хариултууд" хураангуйн цэвэр тооцоо (ticket 56). DB-гүй — `QuizSummaryService` оролдлогуудыг уншиж энд өгнө.
 * Асуултыг `lessons.content`-оос (v2: `type` талбартай; хуучин v1: `multiple` boolean) уншина.
 */

export interface SummaryQuestionDef {
  id: string;
  type: string;
  text: string;
  points: number;
  options: { id: string; text: string }[];
  correctOptionIds: string[];
  scale: { min: number; max: number } | null;
  rows: { id: string; text: string }[];
  columns: { id: string; text: string }[];
}

export interface SummaryAnswer {
  questionId?: string;
  optionIds?: string[];
  text?: string;
  value?: number | string;
  grid?: Record<string, string[]>;
}

export interface SummaryResult {
  questionId: string;
  pointsAwarded: number;
  maxPoints: number;
  needsReview: boolean;
}

export interface SummaryAttempt {
  status: 'PENDING_REVIEW' | 'GRADED';
  answers: SummaryAnswer[];
  results: SummaryResult[] | null;
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** `lessons.content` (v1 эсвэл v2)-ээс асуултуудыг (section-ий дарааллаар) гаргана. */
export function questionDefs(content: unknown): SummaryQuestionDef[] {
  return arr(rec(content).questions).map((raw) => {
    const q = rec(raw);
    const legacy = q.type === undefined;
    return {
      id: str(q.id),
      type: legacy ? (q.multiple ? 'multiple' : 'single') : str(q.type),
      text: str(q.text),
      points: typeof q.points === 'number' ? q.points : 1,
      options: arr(q.options).map((o) => ({ id: str(rec(o).id), text: str(rec(o).text) })),
      correctOptionIds: arr(q.correctOptionIds).map(str),
      scale: q.type === 'scale' ? { min: Number(q.min), max: Number(q.max) } : null,
      rows: arr(q.rows).map((r) => ({ id: str(rec(r).id), text: str(rec(r).text) })),
      columns: arr(q.columns).map((c) => ({ id: str(rec(c).id), text: str(rec(c).text) })),
    };
  });
}

const normalizeText = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function summarizeQuestion(def: SummaryQuestionDef, attempts: SummaryAttempt[]): QuizQuestionSummary {
  const optionCounts = new Map(def.options.map((o) => [o.id, 0]));
  const scaleCounts = new Map<number, number>();
  const gridCounts = new Map<string, number>(); // `${rowId}:${columnId}`
  const textCounts = new Map<string, { text: string; count: number }>();
  let responseCount = 0;
  let pendingCount = 0;
  let judged = 0;
  let correct = 0;

  for (const attempt of attempts) {
    const answer = attempt.answers.find((a) => a.questionId === def.id);
    const picked = answer?.optionIds ?? [];
    const answered =
      picked.length > 0 ||
      (answer?.text ?? '').trim() !== '' ||
      (answer?.value !== undefined && answer.value !== null && answer.value !== '') ||
      Object.values(answer?.grid ?? {}).some((c) => c.length > 0);
    if (answered && answer) {
      responseCount++;
      for (const id of picked) if (optionCounts.has(id)) optionCounts.set(id, (optionCounts.get(id) ?? 0) + 1);
      if (def.type === 'scale' && answer.value !== undefined) {
        const v = Number(answer.value);
        if (Number.isFinite(v)) scaleCounts.set(v, (scaleCounts.get(v) ?? 0) + 1);
      }
      for (const [rowId, cols] of Object.entries(answer.grid ?? {}))
        for (const c of cols) gridCounts.set(`${rowId}:${c}`, (gridCounts.get(`${rowId}:${c}`) ?? 0) + 1);
      if (def.type === 'short' && answer.text && answer.text.trim()) {
        const key = normalizeText(answer.text);
        const e = textCounts.get(key) ?? { text: answer.text.trim().replace(/\s+/g, ' '), count: 0 };
        e.count++;
        textCounts.set(key, e);
      }
    }

    const result = attempt.results?.find((r) => r.questionId === def.id);
    if (result) {
      if (result.needsReview) pendingCount++;
      else if (result.maxPoints > 0) {
        judged++;
        if (result.pointsAwarded >= result.maxPoints) correct++;
      }
    } else if (!attempt.results && def.correctOptionIds.length > 0) {
      // Хуучин (results-гүй) оролдлого: сонголтыг зөв хариулттай харьцуулна
      judged++;
      if (sameSet(picked, def.correctOptionIds)) correct++;
    }
  }

  const out: QuizQuestionSummary = {
    questionId: def.id,
    type: def.type,
    text: def.text,
    points: def.points,
    responseCount,
    correctPercent: judged === 0 ? null : Math.floor((correct * 100) / judged),
    pendingCount,
  };
  if (['single', 'dropdown', 'multiple'].includes(def.type)) {
    out.options = def.options.map((o) => ({
      id: o.id,
      text: o.text,
      count: optionCounts.get(o.id) ?? 0,
      correct: def.correctOptionIds.includes(o.id),
    }));
  } else if (def.type === 'scale' && def.scale) {
    out.scale = [];
    for (let v = def.scale.min; v <= def.scale.max; v++) out.scale.push({ value: v, count: scaleCounts.get(v) ?? 0 });
  } else if (def.type === 'gridSingle' || def.type === 'gridMultiple') {
    out.grid = def.rows.map((r) => ({
      rowId: r.id,
      text: r.text,
      columns: def.columns.map((c) => ({ columnId: c.id, text: c.text, count: gridCounts.get(`${r.id}:${c.id}`) ?? 0 })),
    }));
  } else if (def.type === 'short') {
    out.topAnswers = [...textCounts.values()]
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
      .slice(0, QUIZ_SUMMARY_TOP_ANSWERS);
  }
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function average(values: number[]): number | null {
  return values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return round1(v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2);
}
