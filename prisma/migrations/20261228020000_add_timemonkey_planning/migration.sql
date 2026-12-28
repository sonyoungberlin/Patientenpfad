ALTER TYPE "PlanningProvider" ADD VALUE 'TIMEMONKEY';

CREATE TABLE "TimeMonkeyConnection" (
    "source_id" TEXT NOT NULL,
    "practice_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "api_key_encrypted" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "verified_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TimeMonkeyConnection_pkey" PRIMARY KEY ("source_id")
);

CREATE UNIQUE INDEX "TimeMonkeyConnection_source_id_practice_id_key" ON "TimeMonkeyConnection"("source_id", "practice_id");

ALTER TABLE "TimeMonkeyConnection" ADD CONSTRAINT "TimeMonkeyConnection_source_id_practice_id_fkey" FOREIGN KEY ("source_id", "practice_id") REFERENCES "PracticePlanningSource"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;