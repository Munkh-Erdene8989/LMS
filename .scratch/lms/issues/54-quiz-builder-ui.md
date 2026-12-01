# 54: Багшийн quiz builder UI

**What to build:** Google Form шиг quiz засварлагч. Story 92–98.

**Blocked by:** — (49-тэй зэрэг. `packages/shared/src/quiz.ts`-ийн SPEC төрлүүдийг ашиглана; API хэлбэр = `PATCH /teacher/lessons/:id { content: StoredQuizV2 input }`.)

**Status:** done (worktree feat/54-quiz-builder-ui; typecheck + build ногоон, lint = tsc)

## Хийх
- [x] Quiz тохиргооны самбар: passPercent, maxAttempts, shuffle (2), releaseMode, showMissed/showCorrect/showPoints.
- [x] Section: нэмэх/устгах/нэр/тайлбар/media, "дараа нь" (next/section/submit).
- [x] Асуулт карт: төрөл сонгох (бүх 11 төрөл; dropdown = single-ийн харагдац), текст, тайлбар, required, points, media, feedback (зөв/буруу), төрөл бүрийн талбар (сонголт + зөв хариу + goTo, богино хариултын хувилбарууд + tolerance + gradingMode, scale, grid мөр/багана + зөв, date/time, file хязгаар).
- [x] Чирж дараалал өөрчлөх (асуулт, section хооронд), хуулах, устгах, төрөл солих (боломжтой үед сонголт хадгалах).
- [x] Preview горим (learner-ийн харагдац — 55-ийн компонент бэлэн бол дахин ашиглана, үгүй бол энгийн read-only).
- [x] `problems()` анхааруулгыг харуулах, i18n (mn.json), одоогийн design primitives.
- [x] Компонент тест (байгаа бол) / typecheck.

## Шалгах
- typecheck, lint, build ногоон.

## Хэрэгжүүлсэн тэмдэглэл
- Код: `apps/web/app/teacher/courses/[id]/quiz/` (quiz-editor, question-fields, quiz-preview, quiz-model, quiz-types, css). Хуучин `quiz-editor.tsx` устсан; `page.tsx` `quizV2From`-оор холбогдсон.
- `quiz-types.ts` = SPEC-ээс хуулсан ТҮР төрөл → 49 merge-д `@lms/shared`-аар солино. `problems()`-ийн орон нутгийн хувилбар `quiz-model.ts`-д (shared-ийнхээр солино).
- Merge-д: `quizV2From` нь хуучин v1 view-г (section-1 id-тай) v2 болгодог; API v2 (`version: 2`) шууд өгвөл хэвээр авна. Багшийн GET v2 + answers-ийн яг хэлбэрийг 49-тэй тулгана.
- Зургийн media: upload endpoint байхгүй тул одоогоор fileKey гараар (YouTube холбоос/id бүрэн). Drag: HTML5 + ↑/↓ товч.
- Preview = энгийн read-only (55-ын компонентоор солих боломжтой). Компонент тест байхгүй (web-д test runner байхгүй).
