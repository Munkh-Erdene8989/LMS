# 50: Quiz attempt v2 — IN_PROGRESS, autosave, snapshot, оролдлогын хязгаар

**What to build:** Attempt-ийн шинэ амьдралын мөчлөг: эхлэх → автоматаар хадгалах → илгээх. Story 97, 99.

**Blocked by:** — (49-тэй зэрэг. `StoredQuizV2`/`QuizAnswerV2`/`scoreQuizV2`-ийг SPEC-ийн нэрээр хэрэглэнэ. 49 merge болоогүй бол хамгийн бага stub/import хийж, тэмдэглэнэ.)

**Status:** done

## Хийх
- [x] Prisma: `QuizAttempt`-д `status` (`IN_PROGRESS | PENDING_REVIEW | GRADED`), `quizSnapshot Json?`, `order Json?`, `answers Json`, `results Json?`, `earnedPoints`, `maxPoints`, `submittedAt`, `gradedAt`, `releasedAt`. Хуучин мөрүүд → `GRADED`. Score check constraint-ийг шинэ хэлбэрт тааруулна. Migration `2026120150xxxx_quiz_attempts_v2`. Partial unique: (user, lesson) WHERE status = IN_PROGRESS.
- [x] API: `POST /learning/lessons/:id/quiz/attempts` (эхлэх эсвэл байгаа IN_PROGRESS-ийг буцаах), `PATCH .../attempts/:attemptId` (autosave хариулт), `POST .../attempts/:attemptId/submit`. `maxAttempts`-д зөвхөн илгээсэн оролдлого тооцогдоно.
- [x] Илгээх: snapshot хадгалах, оноолох, `needsReview` байвал `PENDING_REVIEW`, үгүй бол `GRADED`. `releaseMode: manual` бол `releasedAt` null.
- [x] Progress-ийн хамгийн өндөр оноо, lesson дууссан эсэх зөвхөн `GRADED` оролдлогоос.
- [x] Хуучин `POST` quiz submit endpoint байвал шинэ урсгал руу шилжүүлэх (web-ийг 55 шинэчилнэ).
- [x] Integration тест: эхлэх/үргэлжлүүлэх, autosave, хязгаар, pending vs graded, давхар IN_PROGRESS үүсэхгүй.

## Шалгах
- typecheck, lint, тест ногоон.
