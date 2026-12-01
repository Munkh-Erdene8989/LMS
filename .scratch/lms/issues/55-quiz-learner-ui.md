# 55: Learner quiz UI ба үр дүн

**What to build:** Learner quiz бөглөх, автоматаар хадгалах, section-аар явах, үр дүн харах. Story 97, 99.

**Blocked by:** — (50-тай зэрэг. API: `POST /learning/lessons/:id/quiz/attempts`, `PATCH .../attempts/:attemptId`, `POST .../attempts/:attemptId/submit` — SPEC/50-ийн нэрээр.)

**Status:** done (web). Түр таамаглал (49/50-аар баталгаажуулна): attempt `order` = `{questionIds?, optionIds?}`; `GET lesson` дахь `quiz` = `{passPercent,bestScorePercent,attempts[]}`; PATCH body `{answers[]}`; файл upload `POST .../attempts/:id/upload`. Түр төрлүүд: `apps/web/app/quiz/quiz-types.ts`.

## Хийх
- [x] Бүх асуултын төрлийн оролтын компонент (single radio, dropdown select, checkbox, short/paragraph textarea + тоолуур, scale, grid single/multiple, date (includeYear), time, file upload + явц), media (зураг, YouTube).
- [x] Attempt-ийн `order`-оор харуулах, section-аар "Дараах/Өмнөх" (branching-ийг client-д тооцож харуулна, сервер эцэслэнэ), required анхааруулга.
- [x] Autosave (debounce ~1с, хадгалсан төлөв), дахин орвол үргэлжлэх.
- [x] Илгээсний дараа: `PENDING_REVIEW` → "Багш шалгаж байна"; `GRADED` → оноо; settings-ийн дагуу алдсан асуулт / зөв хариулт (never/afterPass/always) / оноо / feedback; `releaseMode` manual ба гаргаагүй бол "Оноо удахгүй гарна".
- [x] Оролдлогын түүх ба үлдсэн оролдлого (maxAttempts).
- [x] i18n, одоогийн learning UI-тай нийцүүлэх.

## Шалгах
- typecheck, lint, build ногоон.
