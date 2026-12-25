BEGIN;

CREATE TABLE "PracticePlanningArea" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "archived_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticePlanningArea_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PracticePlanningArea_id_practice_id_key" UNIQUE ("id", "practice_id")
);

CREATE TABLE "PracticeOrganizationGroup" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "start_minute_of_day" INTEGER,
  "end_minute_of_day" INTEGER,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "archived_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticeOrganizationGroup_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PracticeOrganizationGroup_id_practice_id_key" UNIQUE ("id", "practice_id"),
  CONSTRAINT "PracticeOrganizationGroup_time_window_check" CHECK (
    ("start_minute_of_day" IS NULL AND "end_minute_of_day" IS NULL)
    OR (
      "start_minute_of_day" IS NOT NULL
      AND "end_minute_of_day" IS NOT NULL
      AND "start_minute_of_day" BETWEEN 0 AND 1439
      AND "end_minute_of_day" BETWEEN 0 AND 1439
      AND "start_minute_of_day" <> "end_minute_of_day"
    )
  )
);

CREATE TABLE "PracticePlanningPersonArea" (
  "practice_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "area_id" TEXT NOT NULL,
  CONSTRAINT "PracticePlanningPersonArea_pkey" PRIMARY KEY ("practice_id", "person_id", "area_id")
);

CREATE TABLE "PracticePlanningPersonGroup" (
  "practice_id" TEXT NOT NULL,
  "person_id" TEXT NOT NULL,
  "group_id" TEXT NOT NULL,
  CONSTRAINT "PracticePlanningPersonGroup_pkey" PRIMARY KEY ("practice_id", "person_id", "group_id")
);

CREATE TABLE "PracticeOrganizationGroupArea" (
  "practice_id" TEXT NOT NULL,
  "group_id" TEXT NOT NULL,
  "area_id" TEXT NOT NULL,
  CONSTRAINT "PracticeOrganizationGroupArea_pkey" PRIMARY KEY ("practice_id", "group_id", "area_id")
);

CREATE TABLE "PracticeOrganizationBlock" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "archived_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticeOrganizationBlock_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PracticeOrganizationBlock_id_practice_id_key" UNIQUE ("id", "practice_id")
);

CREATE TABLE "PracticeOrganizationTemplate" (
  "id" TEXT NOT NULL,
  "practice_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "structure" JSONB NOT NULL DEFAULT '{"version":1,"groups":[],"ungroupedFunctions":[]}'::jsonb,
  "archived_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticeOrganizationTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PracticeOrganizationTemplate_id_practice_id_key" UNIQUE ("id", "practice_id")
);

CREATE TABLE "PracticeOrganizationTemplateGroup" (
  "practice_id" TEXT NOT NULL,
  "template_id" TEXT NOT NULL,
  "group_id" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "PracticeOrganizationTemplateGroup_pkey" PRIMARY KEY ("practice_id", "template_id", "group_id")
);

CREATE INDEX "PracticePlanningArea_practice_id_archived_at_sort_order_idx"
  ON "PracticePlanningArea"("practice_id", "archived_at", "sort_order");
CREATE INDEX "PracticeOrganizationGroup_practice_id_archived_at_sort_order_idx"
  ON "PracticeOrganizationGroup"("practice_id", "archived_at", "sort_order");
CREATE INDEX "PracticePlanningPersonArea_practice_id_area_id_idx"
  ON "PracticePlanningPersonArea"("practice_id", "area_id");
CREATE INDEX "PracticePlanningPersonGroup_practice_id_group_id_idx"
  ON "PracticePlanningPersonGroup"("practice_id", "group_id");
CREATE INDEX "PracticeOrganizationGroupArea_practice_id_area_id_idx"
  ON "PracticeOrganizationGroupArea"("practice_id", "area_id");
CREATE INDEX "PracticeOrganizationBlock_practice_id_archived_at_sort_order_idx"
  ON "PracticeOrganizationBlock"("practice_id", "archived_at", "sort_order");
CREATE INDEX "PracticeOrganizationTemplate_practice_id_archived_at_sort_order_idx"
  ON "PracticeOrganizationTemplate"("practice_id", "archived_at", "sort_order");
CREATE INDEX "PracticeOrganizationTemplateGroup_practice_id_group_id_idx"
  ON "PracticeOrganizationTemplateGroup"("practice_id", "group_id");

ALTER TABLE "PracticePlanningArea"
  ADD CONSTRAINT "PracticePlanningArea_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeOrganizationGroup"
  ADD CONSTRAINT "PracticeOrganizationGroup_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticePlanningPersonArea"
  ADD CONSTRAINT "PracticePlanningPersonArea_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticePlanningPersonArea_person_id_practice_id_fkey"
  FOREIGN KEY ("person_id", "practice_id") REFERENCES "PracticePlanningPerson"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticePlanningPersonArea_area_id_practice_id_fkey"
  FOREIGN KEY ("area_id", "practice_id") REFERENCES "PracticePlanningArea"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticePlanningPersonGroup"
  ADD CONSTRAINT "PracticePlanningPersonGroup_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticePlanningPersonGroup_person_id_practice_id_fkey"
  FOREIGN KEY ("person_id", "practice_id") REFERENCES "PracticePlanningPerson"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticePlanningPersonGroup_group_id_practice_id_fkey"
  FOREIGN KEY ("group_id", "practice_id") REFERENCES "PracticeOrganizationGroup"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeOrganizationGroupArea"
  ADD CONSTRAINT "PracticeOrganizationGroupArea_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticeOrganizationGroupArea_group_id_practice_id_fkey"
  FOREIGN KEY ("group_id", "practice_id") REFERENCES "PracticeOrganizationGroup"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticeOrganizationGroupArea_area_id_practice_id_fkey"
  FOREIGN KEY ("area_id", "practice_id") REFERENCES "PracticePlanningArea"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeOrganizationBlock"
  ADD CONSTRAINT "PracticeOrganizationBlock_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeOrganizationTemplate"
  ADD CONSTRAINT "PracticeOrganizationTemplate_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeOrganizationTemplateGroup"
  ADD CONSTRAINT "PracticeOrganizationTemplateGroup_practice_id_fkey"
  FOREIGN KEY ("practice_id") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticeOrganizationTemplateGroup_template_id_practice_id_fkey"
  FOREIGN KEY ("template_id", "practice_id") REFERENCES "PracticeOrganizationTemplate"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticeOrganizationTemplateGroup_group_id_practice_id_fkey"
  FOREIGN KEY ("group_id", "practice_id") REFERENCES "PracticeOrganizationGroup"("id", "practice_id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
