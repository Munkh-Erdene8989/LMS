# 55: Learner quiz UI ба үр дүн

**What to build:** Learner quiz бөглөх, автоматаар хадгалах, section-аар явах, үр дүн харах. Story 97, 99.

**Blocked by:** — (50-тай зэрэг. API: `POST /learning/lessons/:id/quiz/attempts`, `PATCH .../attempts/:attemptId`, `POST .../attempts/:attemptId/submit` — SPEC/50-ийн нэрээр.)

**Status:** todo

## Хийх
- [ ] Бүх асуултын төрлийн оролтын компонент (single radio, dropdown select, checkbox, short/paragraph textarea + тоолуур, scale, grid single/multiple, date (includeYear), time, file upload + явц), media (зураг, YouTube).
- [ ] Attempt-ийн `order`-оор харуулах, section-аар "Дараах/Өмнөх" (branching-ийг client-д тооцож харуулна, сервер эцэслэнэ), required анхааруулга.
- [ ] Autosave (debounce ~1с, хадгалсан төлөв), дахин орвол үргэлжлэх.
- [ ] Илгээсний дараа: `PENDING_REVIEW` → "Багш шалгаж байна"; `GRADED` → оноо; settings-ийн дагуу алдсан асуулт / зөв хариулт (never/afterPass/always) / оноо / feedback; `releaseMode` manual ба гаргаагүй бол "Оноо удахгүй гарна".
- [ ] Оролдлогын түүх ба үлдсэн оролдлого (maxAttempts).
- [ ] i18n, одоогийн learning UI-тай нийцүүлэх.

## Шалгах
- typecheck, lint, build ногоон.
