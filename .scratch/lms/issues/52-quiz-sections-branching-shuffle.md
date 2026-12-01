# 52: Section, branching, shuffle

**What to build:** Section-ийн урсгал, хариултаас хамаарсан шилжилт, асуулт/сонголт холих. Story 96.

**Blocked by:** — (49, 50-тай зэрэг. `sections[].next`, `options[].goToSectionId`, `settings.shuffle*` — SPEC-ийн нэрээр.)

**Status:** done (цэвэр функц + unit тест; 49/50-д холбох цэг доор)

## Хийх
- [x] `apps/api/src/learning/quiz-path.ts`: `computeVisitedPath(quiz, answers)` — эхний section-оос эхлэн single/dropdown-ийн `goToSectionId` (сүүлд хариулсан, section-ий хамгийн сүүлийн шилжүүлэгтэй асуулт), эсвэл `section.next`; `submit` хүрэхэд зогсоно; давталт илрүүлэх (хадгалахад алдаа). Үзсэн асуултын id-уудыг буцаана → `scoreQuizV2`-ийн `visitedQuestionIds`.
- [x] Хадгалах үеийн шалгалт (`problems`/zod refine): байхгүй sectionId руу заахгүй, цикл үүсэхгүй.
- [x] Shuffle: `shuffleQuestions` — section дотор асуултын дараалал; `shuffleOptions` — сонголт (grid мөр/багана холихгүй). Attempt эхлэхэд seed-ээр үүсгэж `order`-т хадгална (`buildAttemptOrder(quiz, seed)` цэвэр функц).
- [x] Required асуулт: илгээх/дараагийн section руу шилжихэд үзсэн замын заавал асуулт хариулагдсан эсэх (API 400 `REQUIRED_MISSING`).
- [x] Unit тест: branching зам, цикл, үзээгүй section оноонд орохгүй, shuffle тогтвортой (ижил seed → ижил дараалал), required.

## Шалгах
- typecheck, lint, тест ногоон.

## Хийсэн (холбох цэг)
- `apps/api/src/learning/quiz-path.ts`: `computeVisitedPath`, `validateQuizFlow` (хадгалахад: байхгүй section + цикл), `buildAttemptOrder(quiz, seed)`, `findMissingRequired` / `assertRequiredAnswered` (400 `REQUIRED_MISSING`, `questionIds`). Төрлүүд structural (`PathQuiz`) — `StoredQuizV2` шууд таарна.
- Тест: `apps/api/test/quiz-path.spec.ts` (22).
- **Холбох цэг (49/50 merge-ийн дараа)**: (1) ticket 49-ийн quiz zod `superRefine`/save-д `validateQuizFlow(quiz)` → хоосон биш бол 400 `INVALID_QUIZ`; (2) ticket 50 attempt start: `buildAttemptOrder(quiz, seed)` → `order`-т хадгалах; (3) autosave/next-section/submit: `computeVisitedPath` → `assertRequiredAnswered(quiz, answers, scope)` (next-section-д тухайн section-ий асуултууд, submit-д `visitedQuestionIds`); (4) `scoreQuizV2(..., visitedQuestionIds)`.
- Шийдвэр: "сүүлд хариулсан" = section доторх асуултын дарааллаар хамгийн сүүлийн шилжүүлэгч (хариултад цаг байхгүй). Required grid = мөр бүр хариулагдсан.
