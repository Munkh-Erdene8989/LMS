# 52: Section, branching, shuffle

**What to build:** Section-ийн урсгал, хариултаас хамаарсан шилжилт, асуулт/сонголт холих. Story 96.

**Blocked by:** — (49, 50-тай зэрэг. `sections[].next`, `options[].goToSectionId`, `settings.shuffle*` — SPEC-ийн нэрээр.)

**Status:** todo

## Хийх
- [ ] `apps/api/src/learning/quiz-path.ts`: `computeVisitedPath(quiz, answers)` — эхний section-оос эхлэн single/dropdown-ийн `goToSectionId` (сүүлд хариулсан, section-ий хамгийн сүүлийн шилжүүлэгтэй асуулт), эсвэл `section.next`; `submit` хүрэхэд зогсоно; давталт илрүүлэх (хадгалахад алдаа). Үзсэн асуултын id-уудыг буцаана → `scoreQuizV2`-ийн `visitedQuestionIds`.
- [ ] Хадгалах үеийн шалгалт (`problems`/zod refine): байхгүй sectionId руу заахгүй, цикл үүсэхгүй.
- [ ] Shuffle: `shuffleQuestions` — section дотор асуултын дараалал; `shuffleOptions` — сонголт (grid мөр/багана холихгүй). Attempt эхлэхэд seed-ээр үүсгэж `order`-т хадгална (`buildAttemptOrder(quiz, seed)` цэвэр функц).
- [ ] Required асуулт: илгээх/дараагийн section руу шилжихэд үзсэн замын заавал асуулт хариулагдсан эсэх (API 400 `REQUIRED_MISSING`).
- [ ] Unit тест: branching зам, цикл, үзээгүй section оноонд орохгүй, shuffle тогтвортой (ижил seed → ижил дараалал), required.

## Шалгах
- typecheck, lint, тест ногоон.
