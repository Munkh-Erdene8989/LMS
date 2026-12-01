# 49: Quiz v2 — schema, JSON migration, оноолох engine

**What to build:** SPEC "Quiz v2" хэсгийн `StoredQuizV2`, `QuizAnswerV2`-ийг `packages/shared/src/quiz.ts`-д (төрөл + zod), API-ийн lesson type, бүх асуултын төрлийн оноолох engine. Story 92–94.

**Blocked by:** — (50–56-тай зэрэг. SPEC-ийн хэлбэрийг яг нэрээр нь мөрдөнө. Энэ ticket хэлбэрийн "эзэн".)

**Status:** todo

## Хийх
- [ ] `packages/shared/src/quiz.ts`: SPEC-ийн бүх төрөл + zod schema (оруулах input ба хадгалах хэлбэр). Хязгаарууд (grid 20×10, section ≤20, acceptedAnswers ≤20, paragraph ≤10000, file ≤50MB). `index.ts`-ээс export.
- [ ] `apps/api/src/catalog/lesson-types.ts`: quiz төрлийг v2 болгох (input → stored transform, id тогтвортой, `problems()` — зөв хариугүй автомат асуулт, хоосон сонголт г.м. монгол тайлбар).
- [ ] `course.view.ts`: learner-т зөв хариу (`correctOptionIds`, `acceptedAnswers`, `correct`, `correctValue`, feedback) хэзээ ч гаргахгүй.
- [ ] `apps/api/src/learning/quiz.ts`: `scoreQuizV2(quiz, answers, visitedQuestionIds?)` → `results[]`, `earned`, `max`, `scorePercent`, `needsReview`. Branching-ийн зам тооцоог 52 хийнэ — энд `visitedQuestionIds` байхгүй бол бүх асуулт.
- [ ] Data migration (`packages/db/prisma/migrations/2026120149xxxx_quiz_v2`): `lessons.content` (type QUIZ) хуучин хэлбэр → v2 (нэг section, single/multiple, points 1). SQL эсвэл SQL+jsonb функц; idempotent.
- [ ] Unit тест: төрөл бүрийн оноолох (short normalize/tolerance/hybrid, grid мөр бүр, scale/date/time, 0 оноо, max=0), migration хөрвүүлэлт.

## Шалгах
- typecheck, lint, холбогдох тест ногоон.
