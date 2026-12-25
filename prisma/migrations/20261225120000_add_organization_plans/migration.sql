BEGIN;

CREATE TABLE "PracticeOrganizationPlan" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE NOT NULL,
  "time_zone" TEXT NOT NULL DEFAULT 'Europe/Berlin',
  "note" TEXT,
  "source_template_id" TEXT,
  "source_template_title" TEXT,
  "snapshot" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticeOrganizationPlan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PracticeOrganizationPlan_date_range_check" CHECK ("end_date" >= "start_date"),
  CONSTRAINT "PracticeOrganizationPlan_version_check" CHECK ("version" > 0),
  CONSTRAINT "PracticeOrganizationPlan_id_practice_id_key" UNIQUE ("id", "practice_id"),
  CONSTRAINT "PracticeOrganizationPlan_practice_id_fkey"
    FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "PracticeOrganizationPlan_practice_id_start_date_end_date_idx"
  ON "PracticeOrganizationPlan"("practice_id", "start_date", "end_date");

COMMIT;