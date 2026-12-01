-- Quiz гараар шалгах / regrade audit (ticket 51).
-- CreateTable
CREATE TABLE "quiz_grade_events" (
    "id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "question_id" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "from_points" INTEGER,
    "to_points" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_grade_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quiz_grade_events_attempt_id_created_at_idx" ON "quiz_grade_events"("attempt_id", "created_at");

-- AddForeignKey
ALTER TABLE "quiz_grade_events" ADD CONSTRAINT "quiz_grade_events_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_grade_events" ADD CONSTRAINT "quiz_grade_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RLS (deny-all, ticket 31)
ALTER TABLE "quiz_grade_events" ENABLE ROW LEVEL SECURITY;
