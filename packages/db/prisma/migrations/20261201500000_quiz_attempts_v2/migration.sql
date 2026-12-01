-- Quiz attempt v2 (ticket 50): IN_PROGRESS → PENDING_REVIEW | GRADED, snapshot, асуулт бүрийн үр дүн.

-- CreateEnum
CREATE TYPE "QuizAttemptStatus" AS ENUM ('IN_PROGRESS', 'PENDING_REVIEW', 'GRADED');

-- Хуучин мөрүүд GRADED (түр DEFAULT), дараа нь шинэ мөрийн default IN_PROGRESS
ALTER TABLE "quiz_attempts"
  ADD COLUMN "status" "QuizAttemptStatus" NOT NULL DEFAULT 'GRADED',
  ADD COLUMN "order" JSONB,
  ADD COLUMN "quiz_snapshot" JSONB,
  ADD COLUMN "results" JSONB,
  ADD COLUMN "earned_points" INTEGER,
  ADD COLUMN "max_points" INTEGER,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "submitted_at" TIMESTAMP(3),
  ADD COLUMN "graded_at" TIMESTAMP(3),
  ADD COLUMN "released_at" TIMESTAMP(3);

-- Хуучин оролдлого: 1 асуулт = 1 оноо, илгээгдсэн/шалгагдсан/нээгдсэн = үүссэн цаг
UPDATE "quiz_attempts"
SET "earned_points" = "correct_count",
    "max_points" = "question_count",
    "updated_at" = "created_at",
    "submitted_at" = "created_at",
    "graded_at" = "created_at",
    "released_at" = "created_at";

ALTER TABLE "quiz_attempts" ALTER COLUMN "status" SET DEFAULT 'IN_PROGRESS';
ALTER TABLE "quiz_attempts" ALTER COLUMN "answers" SET DEFAULT '[]';

-- IN_PROGRESS үед оноо хараахан байхгүй
ALTER TABLE "quiz_attempts"
  ALTER COLUMN "correct_count" DROP NOT NULL,
  ALTER COLUMN "question_count" DROP NOT NULL,
  ALTER COLUMN "score_percent" DROP NOT NULL,
  ALTER COLUMN "pass_percent" DROP NOT NULL,
  ALTER COLUMN "passed" DROP NOT NULL;

-- Score check: шинэ хэлбэр (оноо 0 байж болно — оноогүй quiz; зөвхөн илгээсэн мөрд заавал)
ALTER TABLE "quiz_attempts" DROP CONSTRAINT "quiz_attempts_score_check";
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_score_check" CHECK (
  "status" = 'IN_PROGRESS'
  OR (
    "submitted_at" IS NOT NULL
    AND "earned_points" >= 0
    AND "max_points" >= "earned_points"
    AND "question_count" >= 0
    AND "correct_count" BETWEEN 0 AND "question_count"
    AND "score_percent" BETWEEN 0 AND 100
    AND "pass_percent" BETWEEN 0 AND 100
    AND "passed" IS NOT NULL
  )
);
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_graded_check" CHECK (
  ("status" = 'GRADED') = ("graded_at" IS NOT NULL)
);

-- Learner × lesson бүрт нэгээс олон IN_PROGRESS оролдлого байхгүй
CREATE UNIQUE INDEX "quiz_attempts_one_in_progress_idx" ON "quiz_attempts"("user_id", "lesson_id") WHERE "status" = 'IN_PROGRESS';
