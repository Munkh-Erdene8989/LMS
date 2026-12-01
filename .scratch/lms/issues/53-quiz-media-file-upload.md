# 53: Зураг, YouTube, файл оруулах асуулт

**What to build:** Асуулт/сонголт/section-д зураг ба YouTube, learner файл оруулах асуулт. Story 92, 96.

**Blocked by:** — (49, 50-тай зэрэг. `QuizMedia`, `type: 'file'`, `QuizAnswerV2.fileKeys` — SPEC-ийн нэрээр.)

**Status:** todo

## Хийх
- [ ] Багш: quiz зураг upload signed URL endpoint (одоогийн хичээлийн материалын storage/MIME дүрмийг дахин ашигла; зөвхөн зураг, ≤5MB). Learner view-д `fileKey` → богино хугацаатай signed URL.
- [ ] YouTube: URL → `videoId` parse/validate helper (shared), web-д `youtube-nocookie.com` embed; CSP-д frame-src нэмэх.
- [ ] Learner файл асуулт: IN_PROGRESS attempt-д upload signed URL (`private` bucket, `quiz-answers/<attemptId>/...`), `allowedMime`, `maxBytes`, `maxFiles` шалгалт (assignment-ийн 50MB урсгалыг дахин ашигла), submit үед storage `info()`-оор эцсийн шалгалт.
- [ ] Багш/админ хариултын файл татах signed URL (эрх нь 51-ийн reviewer дүрэм).
- [ ] Тест: MIME/хэмжээ/тоо татгалзах, бусдын attempt руу upload хийхгүй, YouTube parse.

## Шалгах
- typecheck, lint, тест ногоон.
