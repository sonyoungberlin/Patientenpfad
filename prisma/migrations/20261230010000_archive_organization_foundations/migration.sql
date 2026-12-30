BEGIN;

ALTER TABLE "PracticePlanningPerson"
  ADD COLUMN "archived_at" TIMESTAMP(3);

ALTER TABLE "PracticeOrganizationRule"
  ADD COLUMN "archived_at" TIMESTAMP(3);

CREATE INDEX "PracticePlanningPerson_practice_id_archived_at_position_idx"
  ON "PracticePlanningPerson"("practice_id", "archived_at", "position");

CREATE INDEX "PracticeOrganizationRule_practice_id_archived_at_created_at_idx"
  ON "PracticeOrganizationRule"("practice_id", "archived_at", "created_at");

COMMIT;