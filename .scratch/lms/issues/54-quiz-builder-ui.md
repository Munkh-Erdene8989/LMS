# 54: Багшийн quiz builder UI

**What to build:** Google Form шиг quiz засварлагч. Story 92–98.

**Blocked by:** — (49-тэй зэрэг. `packages/shared/src/quiz.ts`-ийн SPEC төрлүүдийг ашиглана; API хэлбэр = `PATCH /teacher/lessons/:id { content: StoredQuizV2 input }`.)

**Status:** todo

## Хийх
- [ ] Quiz тохиргооны самбар: passPercent, maxAttempts, shuffle (2), releaseMode, showMissed/showCorrect/showPoints.
- [ ] Section: нэмэх/устгах/нэр/тайлбар/media, "дараа нь" (next/section/submit).
- [ ] Асуулт карт: төрөл сонгох (бүх 11 төрөл; dropdown = single-ийн харагдац), текст, тайлбар, required, points, media, feedback (зөв/буруу), төрөл бүрийн талбар (сонголт + зөв хариу + goTo, богино хариултын хувилбарууд + tolerance + gradingMode, scale, grid мөр/багана + зөв, date/time, file хязгаар).
- [ ] Чирж дараалал өөрчлөх (асуулт, section хооронд), хуулах, устгах, төрөл солих (боломжтой үед сонголт хадгалах).
- [ ] Preview горим (learner-ийн харагдац — 55-ийн компонент бэлэн бол дахин ашиглана, үгүй бол энгийн read-only).
- [ ] `problems()` анхааруулгыг харуулах, i18n (mn.json), одоогийн design primitives.
- [ ] Компонент тест (байгаа бол) / typecheck.

## Шалгах
- typecheck, lint, build ногоон.
