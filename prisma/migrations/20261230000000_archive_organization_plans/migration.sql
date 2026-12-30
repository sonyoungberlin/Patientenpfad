ALTER TABLE "PracticeOrganizationPlan"
ADD COLUMN "archived_at" TIMESTAMP(3);

CREATE INDEX "PracticeOrganizationPlan_practice_archived_period_idx"
ON "PracticeOrganizationPlan"("practice_id", "archived_at", "start_date", "end_date");