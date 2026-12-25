ALTER TABLE "PracticeOrganizationGroup"
  ADD COLUMN "content_refs" JSONB NOT NULL DEFAULT '[]'::jsonb;
