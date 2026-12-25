BEGIN;

CREATE TYPE "PlanningProvider" AS ENUM ('GOOGLE_CALENDAR');
CREATE TYPE "PlanningSourceConnectionStatus" AS ENUM ('DISCONNECTED', 'CONNECTED', 'REAUTH_REQUIRED');

CREATE TABLE "PracticePlanningSource" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "provider" "PlanningProvider" NOT NULL DEFAULT 'GOOGLE_CALENDAR',
  "is_active" BOOLEAN NOT NULL DEFAULT false,
  "leading_practice_id" TEXT,
  "connection_status" "PlanningSourceConnectionStatus" NOT NULL DEFAULT 'DISCONNECTED',
  "last_error" TEXT,
  "connected_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticePlanningSource_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PracticePlanningSource_leading_practice_id_check"
    CHECK ("leading_practice_id" IS NULL OR ("leading_practice_id" = "practice_id" AND "is_active"))
);

CREATE TABLE "PracticePlanningResourceMapping" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "source_id" TEXT NOT NULL,
  "external_resource_id" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "time_zone" TEXT,
  "person_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticePlanningResourceMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PracticePlanningSource_id_practice_id_key"
  ON "PracticePlanningSource"("id", "practice_id");
CREATE UNIQUE INDEX "PracticePlanningSource_leading_practice_id_key"
  ON "PracticePlanningSource"("leading_practice_id");
CREATE UNIQUE INDEX "PracticePlanningSource_practice_id_provider_key"
  ON "PracticePlanningSource"("practice_id", "provider");
CREATE INDEX "PracticePlanningSource_practice_id_is_active_idx"
  ON "PracticePlanningSource"("practice_id", "is_active");
CREATE UNIQUE INDEX "PracticePlanningResourceMapping_practice_id_source_id_external_resource_id_key"
  ON "PracticePlanningResourceMapping"("practice_id", "source_id", "external_resource_id");
CREATE INDEX "PracticePlanningResourceMapping_practice_id_person_id_idx"
  ON "PracticePlanningResourceMapping"("practice_id", "person_id");

ALTER TABLE "PracticePlanningSource"
  ADD CONSTRAINT "PracticePlanningSource_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "PracticePlanningSource" (
  "id", "practice_id", "provider", "is_active", "leading_practice_id",
  "connection_status", "last_error", "connected_at", "created_at", "updated_at"
)
SELECT
  'planning-source-google-' || md5(candidate."practice_id"),
  candidate."practice_id",
  'GOOGLE_CALENDAR'::"PlanningProvider",
  connection."id" IS NOT NULL,
  CASE WHEN connection."id" IS NOT NULL THEN candidate."practice_id" ELSE NULL END,
  CASE connection."status"::TEXT
    WHEN 'CONNECTED' THEN 'CONNECTED'::"PlanningSourceConnectionStatus"
    WHEN 'REAUTH_REQUIRED' THEN 'REAUTH_REQUIRED'::"PlanningSourceConnectionStatus"
    ELSE 'DISCONNECTED'::"PlanningSourceConnectionStatus"
  END,
  connection."last_error",
  connection."connected_at",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (
  SELECT "practice_id" FROM "GoogleCalendarConnection"
  UNION
  SELECT "practice_id" FROM "GoogleCalendarSelection"
) AS candidate
LEFT JOIN "GoogleCalendarConnection" AS connection
  ON connection."practice_id" = candidate."practice_id";

ALTER TABLE "GoogleCalendarConnection" ADD COLUMN "source_id" TEXT;
UPDATE "GoogleCalendarConnection" AS connection
SET "source_id" = source."id"
FROM "PracticePlanningSource" AS source
WHERE source."practice_id" = connection."practice_id"
  AND source."provider" = 'GOOGLE_CALENDAR'::"PlanningProvider";
ALTER TABLE "GoogleCalendarConnection" ALTER COLUMN "source_id" SET NOT NULL;
CREATE UNIQUE INDEX "GoogleCalendarConnection_source_id_key"
  ON "GoogleCalendarConnection"("source_id");
CREATE UNIQUE INDEX "GoogleCalendarConnection_source_id_practice_id_key"
  ON "GoogleCalendarConnection"("source_id", "practice_id");
ALTER TABLE "GoogleCalendarConnection"
  ADD CONSTRAINT "GoogleCalendarConnection_source_id_practice_id_fkey"
  FOREIGN KEY ("source_id", "practice_id")
  REFERENCES "PracticePlanningSource"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "PracticePlanningResourceMapping" (
  "id", "practice_id", "source_id", "external_resource_id", "display_name",
  "time_zone", "person_id", "created_at", "updated_at"
)
SELECT
  'planning-resource-' || selection."id",
  selection."practice_id",
  source."id",
  selection."calendar_id",
  selection."summary",
  selection."time_zone",
  selection."person_id",
  selection."created_at",
  selection."updated_at"
FROM "GoogleCalendarSelection" AS selection
JOIN "PracticePlanningSource" AS source
  ON source."practice_id" = selection."practice_id"
  AND source."provider" = 'GOOGLE_CALENDAR'::"PlanningProvider";

ALTER TABLE "PracticePlanningResourceMapping"
  ADD CONSTRAINT "PracticePlanningResourceMapping_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticePlanningResourceMapping"
  ADD CONSTRAINT "PracticePlanningResourceMapping_source_id_practice_id_fkey"
  FOREIGN KEY ("source_id", "practice_id")
  REFERENCES "PracticePlanningSource"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticePlanningResourceMapping"
  ADD CONSTRAINT "PracticePlanningResourceMapping_person_id_practice_id_fkey"
  FOREIGN KEY ("person_id", "practice_id")
  REFERENCES "PracticePlanningPerson"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;