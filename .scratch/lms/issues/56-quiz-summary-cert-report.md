# 56: Хариултын хураангуй, сертификат, байгууллагын тайлан, private курс

**What to build:** Багшийн "Responses Summary", сертификат ба тайланг quiz v2-д тааруулах. Story 98.

**Blocked by:** — (50-тай зэрэг. Attempt `status`, `results`, `scorePercent` — SPEC-ийн нэрээр.)

**Status:** todo

## Хийх
- [ ] API `GET /teacher/lessons/:id/quiz/summary`: илгээсэн оролдлогын тоо, дундаж/медиан оноо, асуулт бүрийн тархалт (сонголт/мөр-багана/scale тоолол, богино хариултын давтамж топ 20, зөв хувь), pending тоо. Эрх = курсийн багш/админ.
- [ ] Web: quiz lesson-ий "Хариултууд" таб — график (dataviz дүрэм), асуулт бүрийн карт.
- [ ] Сертификат: quiz дундаж = quiz бүрийн хамгийн өндөр `GRADED` `scorePercent`-ийн энгийн дундаж; max=0 quiz орохгүй; `GRADED` оролдлогогүй, гэхдээ pending-тэй quiz байвал сертификат хүлээгдэнэ.
- [ ] Байгууллагын тайлан (48): best score зөвхөн `GRADED`; "(+N хүлээгдэж буй)" тэмдэг; CSV `pending_reviews` багана.
- [ ] Private курс: quiz-д paragraph/file зөвшөөрөгдөнө (assignment-ийн хориг үүнд хамаарахгүй) — validation байвал шалга.
- [ ] Integration тест: summary тоо, сертификатын дүрэм (pending, max=0), тайлангийн pending.

## Шалгах
- typecheck, lint, тест ногоон.
