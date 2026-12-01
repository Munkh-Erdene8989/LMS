# 51: Гараар шалгах, regrade, audit, мэдэгдэл

**What to build:** Багш/админ гараар шалгах дараалал, оноо өөрчлөх, дахин оноолох, мэдэгдэл. Story 95.

**Blocked by:** — (49, 50-тай зэрэг. SPEC-ийн attempt талбар/төлвийг мөрдөнө.)

**Status:** done (feat/51-quiz-manual-grading, 50 дээр суурилсан). quiz-grading.spec 14 тест ногоон.

## Хийх
- [ ] Prisma `QuizGradeEvent` (`quiz_grade_events`): attemptId, questionId, actorId, fromPoints, toPoints, comment, createdAt. Migration `2026120151xxxx_quiz_grade_events`.
- [ ] Эрх: нийтийн курст эзэн багш + админ, private курст house teacher + админ (assignment reviewer-ийн логикийг дахин ашигла).
- [ ] API (teacher): шалгах дараалал (`PENDING_REVIEW` оролдлогууд, тоо — badge-д), оролдлого дэлгэрэнгүй, асуулт бүрт оноо + тайлбар өгөх; бүх `needsReview` шалгагдмагц `GRADED`, `gradedAt`; `releaseMode` manual бол "оноо гаргах" үйлдэл.
- [ ] Regrade: аль ч `GRADED` хариултын оноо өөрчлөх → дахин бодох, audit, learner мэдэгдэл. Сертификат буцаахгүй.
- [ ] "Дахин оноолох": одоогийн quiz түлхүүрээр бүх илгээсэн оролдлогын автомат хэсгийг дахин бодох (snapshot-ийн түлхүүр шинэчлэгдэнэ; гараар өгсөн оноо хэвээр).
- [ ] Мэдэгдэл: багшид "шалгах хариулт ирлээ", learner-т "оноо гарлаа/өөрчлөгдлөө" (Notifications модуль, mn.json).
- [ ] Web (teacher): шалгах дарааллын хуудас + badge, хариулт харах (урт текст, файл signed URL), оноо/тайлбар оруулах.
- [ ] Integration тест: эрх, pending→graded, regrade audit, мэдэгдэл.

## Шалгах
- typecheck, lint, тест ногоон.
