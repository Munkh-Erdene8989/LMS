import { randomUUID } from 'node:crypto';
import {
  QUIZ_DEFAULT_PASS_PERCENT,
  QUIZ_MAX_OPTIONS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_V2_DEFAULT_SETTINGS,
  quizV2Schema,
  type QuizBranchOption,
  type QuizQuestion,
  type StoredQuizV2,
} from '@lms/shared';
import { z } from 'zod';

/** Шинэ (хоосон) quiz: нэг section, асуултгүй. Id нь үүсгэх үед нэг удаа тогтоогдож `lessons.content`-д хадгалагдана. */
export function emptyQuizV2(): StoredQuizV2 {
  return {
    version: 2,
    settings: { ...QUIZ_V2_DEFAULT_SETTINGS, passPercent: QUIZ_DEFAULT_PASS_PERCENT },
    sections: [{ id: randomUUID(), title: '', description: '', media: null, next: { kind: 'next' } }],
    questions: [],
  };
}

/**
 * Хуучин (v1) оролт — `{ passPercent, questions: [{ multiple, options: [{ correct }] }] }`. Ticket 50 editor v2-д
 * шилжтэл хуучин editor ажиллахын тулд API хоёр хэлбэрийг хоёуланг нь хүлээн авч v2 болгон хадгална.
 */
const LegacyQuizInput = z
  .object({
    passPercent: z.number().int().min(0).max(100),
    questions: z
      .array(
        z.object({
          id: z.string().uuid().optional(),
          text: z.string().trim().max(2000),
          multiple: z.boolean(),
          options: z
            .array(z.object({ id: z.string().uuid().optional(), text: z.string().trim().max(500), correct: z.boolean() }))
            .max(QUIZ_MAX_OPTIONS),
        }),
      )
      .max(QUIZ_MAX_QUESTIONS),
  })
  .strict();

type LegacyQuizInput = z.infer<typeof LegacyQuizInput>;

/** Хуучин хэлбэр → v2 (нэг section, single/multiple, points 1). Ирсэн id-г хадгална, давхардсан/байхгүй бол шинээр. */
export function legacyQuizToV2(input: LegacyQuizInput): StoredQuizV2 {
  const seen = new Set<string>();
  const fresh = (id?: string) => {
    const value = id && !seen.has(id) ? id : randomUUID();
    seen.add(value);
    return value;
  };
  const sectionId = randomUUID();
  const questions: QuizQuestion[] = input.questions.map((q) => {
    const qid = fresh(q.id);
    const options = q.options.map((o) => ({ id: fresh(o.id), text: o.text, correct: o.correct }));
    const base = {
      id: qid,
      sectionId,
      text: q.text,
      description: '',
      required: false,
      points: 1,
      media: null,
      feedback: { correct: '', incorrect: '' },
    };
    const correctOptionIds = options.filter((o) => o.correct).map((o) => o.id);
    return q.multiple
      ? { ...base, type: 'multiple', options: options.map((o) => ({ id: o.id, text: o.text, media: null })), correctOptionIds }
      : {
          ...base,
          type: 'single',
          options: options.map((o): QuizBranchOption => ({ id: o.id, text: o.text, media: null, goToSectionId: null })),
          correctOptionIds,
        };
  });
  return {
    version: 2,
    settings: { ...QUIZ_V2_DEFAULT_SETTINGS, passPercent: input.passPercent },
    sections: [{ id: sectionId, title: '', description: '', media: null, next: { kind: 'submit' } }],
    questions,
  };
}

/** `PATCH /teacher/lessons/:id { content }` — v2 (`version: 2`) эсвэл хуучин хэлбэр. */
export const QuizInputV2: z.ZodType<StoredQuizV2, z.ZodTypeDef, unknown> = z.any().transform((raw, ctx): StoredQuizV2 => {
  const isV2 = typeof raw === 'object' && raw !== null && 'version' in raw;
  const parsed = isV2 ? quizV2Schema.safeParse(raw) : LegacyQuizInput.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) ctx.addIssue(issue);
    return z.NEVER;
  }
  return isV2 ? (parsed.data as StoredQuizV2) : legacyQuizToV2(parsed.data as LegacyQuizInput);
});

const TYPE_LABEL: Record<QuizQuestion['type'], string> = {
  single: 'нэг сонголттой',
  dropdown: 'нэг сонголттой (dropdown)',
  multiple: 'олон сонголттой',
  short: 'богино хариулт',
  paragraph: 'урт хариулт',
  scale: 'шугаман хэмжүүр',
  gridSingle: 'нэг сонголттой grid',
  gridMultiple: 'олон сонголттой grid',
  date: 'огноо',
  time: 'цаг',
  file: 'файл оруулах',
};

/** Шалгуулахаар илгээхэд дутуу зүйлс (монгол тайлбар). Зөв хариугүй автомат (оноотой) асуултыг заавал барина. */
export function quizProblems(quiz: StoredQuizV2): string[] {
  const questions = quiz?.questions ?? [];
  if (questions.length === 0) return ['Quiz-д асуулт алга'];
  const problems: string[] = [];
  (quiz.sections ?? []).forEach((s, i) => {
    if (!questions.some((q) => q.sectionId === s.id)) problems.push(`${i + 1}-р хэсэг: асуулт алга`);
  });
  questions.forEach((q, i) => {
    const n = `${i + 1}-р асуулт (${TYPE_LABEL[q.type] ?? q.type})`;
    if (!q.text.trim()) problems.push(`${n}: асуулт хоосон`);
    switch (q.type) {
      case 'single':
      case 'dropdown':
      case 'multiple':
        if (q.options.length < 2) problems.push(`${n}: дор хаяж 2 сонголт`);
        if (q.options.some((o) => !o.text.trim() && !o.media)) problems.push(`${n}: хоосон сонголт`);
        if (q.correctOptionIds.length === 0) problems.push(`${n}: зөв хариулт сонгоогүй`);
        else if (q.type !== 'multiple' && q.correctOptionIds.length > 1) problems.push(`${n}: нэг сонголттой асуултад нэг л зөв хариулт`);
        break;
      case 'short':
        if (q.gradingMode === 'auto' && q.acceptedAnswers.filter((a) => a.trim()).length === 0) {
          problems.push(`${n}: зөв хариулт оруулаагүй (эсвэл гараар шалгахаар тохируулна уу)`);
        }
        break;
      case 'scale':
        if (q.points > 0 && q.correctValue === null) problems.push(`${n}: оноотой боловч зөв утга тохируулаагүй`);
        break;
      case 'date':
      case 'time':
        if (q.points > 0 && q.correctValue === null) problems.push(`${n}: оноотой боловч зөв хариулт тохируулаагүй`);
        break;
      case 'gridSingle':
      case 'gridMultiple':
        if (q.rows.length === 0) problems.push(`${n}: мөр алга`);
        if (q.columns.length < 2) problems.push(`${n}: дор хаяж 2 багана`);
        if (q.rows.some((r) => !r.text.trim()) || q.columns.some((c) => !c.text.trim())) problems.push(`${n}: хоосон мөр/багана`);
        if (q.points > 0 && q.rows.some((r) => (q.correct[r.id] ?? []).length === 0)) problems.push(`${n}: зөв хариулт сонгоогүй мөр байна`);
        if (q.type === 'gridSingle' && Object.values(q.correct).some((c) => c.length > 1)) problems.push(`${n}: нэг сонголттой grid-ийн мөрөнд нэг л зөв хариулт`);
        break;
      case 'paragraph':
      case 'file':
        break;
    }
  });
  return problems;
}
