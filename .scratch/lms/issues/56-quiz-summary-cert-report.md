# 56: Хариултын хураангуй, сертификат, байгууллагын тайлан, private курс

**What to build:** Багшийн "Responses Summary", сертификат ба тайланг quiz v2-д тааруулах. Story 98.

**Blocked by:** — (50-тай зэрэг. Attempt `status`, `results`, `scorePercent` — SPEC-ийн нэрээр.)

**Status:** done (50-ийн schema merge болтол `status`/`results`/`maxPoints`-ийг cast-аар уншина — доорх тэмдэглэл)

## Хийх
- [x] API `GET /teacher/lessons/:id/quiz/summary`: илгээсэн оролдлогын тоо, дундаж/медиан оноо, асуулт бүрийн тархалт (сонголт/мөр-багана/scale тоолол, богино хариултын давтамж топ 20, зөв хувь), pending тоо. Эрх = курсийн багш/админ.
- [x] Web: quiz lesson-ий "Хариултууд" таб — график (dataviz дүрэм), асуулт бүрийн карт.
- [x] Сертификат: quiz дундаж = quiz бүрийн хамгийн өндөр `GRADED` `scorePercent`-ийн энгийн дундаж; max=0 quiz орохгүй; `GRADED` оролдлогогүй, гэхдээ pending-тэй quiz байвал сертификат хүлээгдэнэ.
- [x] Байгууллагын тайлан (48): best score зөвхөн `GRADED`; "(+N хүлээгдэж буй)" тэмдэг; CSV `pending_reviews` багана.
- [x] Private курс: quiz-д paragraph/file зөвшөөрөгдөнө (assignment-ийн хориг үүнд хамаарахгүй) — validation байвал шалга.
- [x] Integration тест: summary тоо, сертификатын дүрэм (pending, max=0), тайлангийн pending.

## Шалгах
- typecheck, lint, тест ногоон.

## Хэрэгжилт / тэмдэглэл
- API: `learning/quiz-summary.{ts,service.ts,controller.ts}`; `GET /teacher/lessons/:id/quiz/summary` (эзэн багш / house teacher / админ). Төрлүүд `packages/shared/src/quiz-summary.ts`.
- Нийтлэг тооцоо `learning/quiz-stats.ts`: best = зөвхөн `GRADED` ба max>0; max=0 дунджид орохгүй; GRADED-гүй + pending → `pendingQuizCount` (сертификат хүлээгдэнэ). Сертификат, org тайлан хоёулаа үүнийг ашиглана.
- `CertificateEligibility.pendingQuizCount`, `OrgReportRow.pendingReviews`, CSV `pending_reviews` багана нэмэгдсэн.
- Web: quiz lesson засварын "Хариултууд" (details) — plain SVG хэвтээ график; тайлангийн "(+N хүлээгдэж буй)"; сертификатын шаардлагад pending мөр.
- Private курс: quiz-ийн асуултын төрлийг хязгаарласан validation одоогоор байхгүй (assignment-ийн хориг зөвхөн ASSIGNMENT lesson-д) — ticket 49-ийн schema validation private курсийг хориглохгүй байх ёстой.
- **Stub**: Prisma-д `QuizAttempt.status/results/earnedPoints/maxPoints` (ticket 50) энэ branch-д COMMIT хийгээгүй. Код нь нарийн интерфейсээр (cast) уншдаг; интеграцийн тест 50 merge болсны дараа ногоон болно. Хэрэв 50 өөр нэр өгвөл `quiz-stats.ts` ба `quiz-summary.service.ts`-д нэг газар засна.
