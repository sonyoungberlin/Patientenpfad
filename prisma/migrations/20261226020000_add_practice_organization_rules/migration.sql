CREATE TABLE "PracticeOrganizationRule" (
    "id" TEXT NOT NULL,
    "practice_id" TEXT NOT NULL,
    "definition" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticeOrganizationRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PracticeOrganizationRule_practice_id_is_active_created_at_idx"
ON "PracticeOrganizationRule"("practice_id", "is_active", "created_at");

CREATE UNIQUE INDEX "PracticeOrganizationRule_id_practice_id_key"
ON "PracticeOrganizationRule"("id", "practice_id");

ALTER TABLE "PracticeOrganizationRule"
ADD CONSTRAINT "PracticeOrganizationRule_practice_id_fkey"
FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
