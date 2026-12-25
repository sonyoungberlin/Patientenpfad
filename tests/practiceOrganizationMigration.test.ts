import { readFileSync } from "node:fs";
import path from "node:path";

const migration = readFileSync(path.join(
  process.cwd(),
  "prisma/migrations/20261216000000_add_organization_foundation/migration.sql",
), "utf8");

const libraryMigration = readFileSync(path.join(
  process.cwd(),
  "prisma/migrations/20261225000000_add_organization_library_references/migration.sql",
), "utf8");
const planMigration = readFileSync(path.join(
  process.cwd(),
  "prisma/migrations/20261225120000_add_organization_plans/migration.sql",
), "utf8");
const planningFlagMigration = readFileSync(path.join(
  process.cwd(),
  "prisma/migrations/20261225130000_add_organization_planning_feature_flag/migration.sql",
), "utf8");

describe("Organisationsgrundlagen-Migration", () => {
  it("ergänzt nur die Gruppenreferenzen und lässt bestehende Gruppen ohne Inhalte gültig", () => {
    expect(libraryMigration.trim()).toMatch(/^ALTER TABLE "PracticeOrganizationGroup"\s+ADD COLUMN "content_refs" JSONB NOT NULL DEFAULT '\[\]'::jsonb;$/);
  });
  it("verankert Planperson- und Bereichszuordnungen an derselben Praxis", () => {
    expect(migration).toMatch(/FOREIGN KEY \("person_id", "practice_id"\) REFERENCES "PracticePlanningPerson"\("id", "practice_id"\)/);
    expect(migration).toMatch(/FOREIGN KEY \("area_id", "practice_id"\) REFERENCES "PracticePlanningArea"\("id", "practice_id"\)/);
    expect(migration).toMatch(/FOREIGN KEY \("group_id", "practice_id"\) REFERENCES "PracticeOrganizationGroup"\("id", "practice_id"\)/);
  });

  it("erlaubt optionale und mitternachtsübergreifende Zeitfenster, aber keine halben oder leeren Zeiträume", () => {
    expect(migration).toMatch(/\("start_minute_of_day" IS NULL AND "end_minute_of_day" IS NULL\)/);
    expect(migration).toMatch(/"start_minute_of_day" IS NOT NULL[\s\S]*?AND "end_minute_of_day" IS NOT NULL/);
    expect(migration).toMatch(/BETWEEN 0 AND 1439/);
    expect(migration).toMatch(/"start_minute_of_day" <> "end_minute_of_day"/);
    expect(migration).not.toMatch(/"end_minute_of_day"\s*>\s*"start_minute_of_day"/);
  });

  it("legt keine Berechtigungsfelder und keine Organisationspläne aus Phase 3B an", () => {
    expect(migration).not.toMatch(/permission|capability|OrganizationPlan/i);
    expect(migration).not.toMatch(/GoogleCalendarConnection|GoogleCalendarSelection/);
  });

  it("ergänzt Organisationspläne und Pilotfreigabe ohne destruktive Alt-Schemaänderungen", () => {
    expect(planMigration).toMatch(/CREATE TABLE "PracticeOrganizationPlan"/);
    expect(planMigration).toMatch(/FOREIGN KEY \("practice_id"\) REFERENCES "Practice"\("id"\)/);
    expect(planMigration).not.toMatch(/\bDROP\b|\bUPDATE\s+(?!CASCADE\b)|\bDELETE\s+FROM\b/i);
    expect(planningFlagMigration.trim()).toMatch(/^ALTER TABLE "Practice"\s+ADD COLUMN "organization_planning_enabled" BOOLEAN NOT NULL DEFAULT false;$/);
    expect(planningFlagMigration).not.toMatch(/\bDROP\b|\bUPDATE\s+(?!CASCADE\b)|\bDELETE\s+FROM\b/i);
  });
});
