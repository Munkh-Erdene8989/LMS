# 53: Зураг, YouTube, файл оруулах асуулт

**What to build:** Асуулт/сонголт/section-д зураг ба YouTube, learner файл оруулах асуулт. Story 92, 96.

**Blocked by:** — (49, 50-тай зэрэг. `QuizMedia`, `type: 'file'`, `QuizAnswerV2.fileKeys` — SPEC-ийн нэрээр.)

**Status:** done (API + shared + CSP; web embed/UI нь 54/55-д)

## Хийх
- [x] Багш: quiz зураг upload signed URL endpoint (одоогийн хичээлийн материалын storage/MIME дүрмийг дахин ашигла; зөвхөн зураг, ≤5MB). Learner view-д `fileKey` → богино хугацаатай signed URL.
- [x] YouTube: URL → `videoId` parse/validate helper (shared), web-д `youtube-nocookie.com` embed; CSP-д frame-src нэмэх.
- [x] Learner файл асуулт: IN_PROGRESS attempt-д upload signed URL (`private` bucket, `quiz-answers/<attemptId>/...`), `allowedMime`, `maxBytes`, `maxFiles` шалгалт (assignment-ийн 50MB урсгалыг дахин ашигла), submit үед storage `info()`-оор эцсийн шалгалт.
- [x] Багш/админ хариултын файл татах signed URL (эрх нь 51-ийн reviewer дүрэм).
- [x] Тест: MIME/хэмжээ/тоо татгалзах, бусдын attempt руу upload хийхгүй, YouTube parse.

## Шалгах
- typecheck, lint, тест ногоон.

## Хэрэгжүүлсэн (ticket 53)
- shared: `packages/shared/src/quiz-media.ts` — `QuizMedia`, `parseYouTubeVideoId`, `youtubeEmbedUrl`, `mimeAllowed`, зураг/файлын хязгаар, key prefix. **STUB**: 49 `quiz.ts`-д бүрэн схем орохоор `QuizMedia`-г нэгтгэнэ.
- Багш: `POST /teacher/lessons/:id/quiz-image-upload` (зөвхөн jpg/png/webp/gif, ≤5MB) → PUT → `POST .../quiz-image-confirm` (storage `info()`-оор шалгаж, буруу бол устгана). Learner: `GET /learning/lessons/:id/quiz-media/url?fileKey=` (10 мин signed URL).
- Learner файл: `POST /learning/quiz-attempts/:attemptId/file-upload` (зөвхөн өөрийн IN_PROGRESS attempt, `allowedMime`/`maxBytes`), key `quiz-answers/<attemptId>/<questionId>/...` (private bucket). `QuizFilesService.validateAnswerFiles(attemptId, questionId, fileKeys)` — **50 нь хадгалах/илгээх үед заавал дуудна** (maxFiles, prefix, `info()`, MIME, хэмжээ).
- Шалгагч/өөрөө татах: `GET /learning/quiz-attempts/:attemptId/files/url?fileKey=`.
- CSP `frame-src` + `https://www.youtube-nocookie.com`.
- **STUB**: `QUIZ_ATTEMPT_PORT` (`StubQuizAttemptPort`: `find` → null, `canReview` → курсийн багш/админ). 50 `find`-ийг, 51 `canReview`-ийг (private курс house teacher) бодитоор солино. Тест fake port-оор.
