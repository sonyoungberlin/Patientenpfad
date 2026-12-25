BEGIN;

CREATE TYPE "GoogleCalendarConnectionStatus" AS ENUM ('CONNECTED', 'REAUTH_REQUIRED');

CREATE TABLE "GoogleCalendarConnection" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "refresh_token_encrypted" TEXT NOT NULL,
  "status" "GoogleCalendarConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
  "last_error" TEXT,
  "connected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoogleCalendarConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GoogleCalendarOAuthTransaction" (
  "id" TEXT NOT NULL,
  "state_hash" TEXT NOT NULL,
  "pkce_encrypted" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GoogleCalendarOAuthTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PracticePlanningPerson" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "initials" TEXT NOT NULL,
  "color" TEXT NOT NULL DEFAULT '#246b8e',
  "position" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticePlanningPerson_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GoogleCalendarSelection" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "calendar_id" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "time_zone" TEXT,
  "person_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoogleCalendarSelection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GoogleCalendarConnection_practice_id_key"
  ON "GoogleCalendarConnection"("practice_id");
CREATE UNIQUE INDEX "GoogleCalendarOAuthTransaction_state_hash_key"
  ON "GoogleCalendarOAuthTransaction"("state_hash");
CREATE INDEX "GoogleCalendarOAuthTransaction_practice_id_expires_at_idx"
  ON "GoogleCalendarOAuthTransaction"("practice_id", "expires_at");
CREATE INDEX "GoogleCalendarOAuthTransaction_account_id_expires_at_idx"
  ON "GoogleCalendarOAuthTransaction"("account_id", "expires_at");
CREATE UNIQUE INDEX "PracticePlanningPerson_id_practice_id_key"
  ON "PracticePlanningPerson"("id", "practice_id");
CREATE INDEX "PracticePlanningPerson_practice_id_position_idx"
  ON "PracticePlanningPerson"("practice_id", "position");
CREATE UNIQUE INDEX "GoogleCalendarSelection_practice_id_calendar_id_key"
  ON "GoogleCalendarSelection"("practice_id", "calendar_id");
CREATE INDEX "GoogleCalendarSelection_practice_id_person_id_idx"
  ON "GoogleCalendarSelection"("practice_id", "person_id");

ALTER TABLE "GoogleCalendarConnection"
  ADD CONSTRAINT "GoogleCalendarConnection_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoogleCalendarOAuthTransaction"
  ADD CONSTRAINT "GoogleCalendarOAuthTransaction_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoogleCalendarOAuthTransaction"
  ADD CONSTRAINT "GoogleCalendarOAuthTransaction_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticePlanningPerson"
  ADD CONSTRAINT "PracticePlanningPerson_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoogleCalendarSelection"
  ADD CONSTRAINT "GoogleCalendarSelection_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoogleCalendarSelection"
  ADD CONSTRAINT "GoogleCalendarSelection_person_id_practice_id_fkey"
  FOREIGN KEY ("person_id", "practice_id")
  REFERENCES "PracticePlanningPerson"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;