import { readFileSync } from "node:fs";
import path from "node:path";

const migration = readFileSync(path.join(
  process.cwd(),
  "prisma/migrations/20261214000000_add_provider_neutral_planning_sources/migration.sql",
), "utf8");
const privacyMigration = readFileSync(path.join(
  process.cwd(),
  "prisma/migrations/20261215000000_remove_external_calendar_names/migration.sql",
), "utf8");

describe("anbieterneutrale Quellenmigration", () => {
  it("sichert Ressource und Planperson mit zusammengesetzten Praxis-FKs ab", () => {
    expect(migration).toMatch(/FOREIGN KEY \("source_id", "practice_id"\)[\s\S]*?REFERENCES "PracticePlanningSource"\("id", "practice_id"\)/);
    expect(migration).toMatch(/FOREIGN KEY \("person_id", "practice_id"\)[\s\S]*?REFERENCES "PracticePlanningPerson"\("id", "practice_id"\)/);
  });

  it("erzwingt höchstens eine führende Quelle pro Praxis auf Datenbankebene", () => {
    expect(migration).toMatch(/CREATE UNIQUE INDEX "PracticePlanningSource_leading_practice_id_key"/);
    expect(migration).toMatch(/CHECK \("leading_practice_id" IS NULL OR \("leading_practice_id" = "practice_id" AND "is_active"\)\)/);
  });

  it("übernimmt vorhandene Google-Zuordnungen und löscht keine Legacy-Tabellen", () => {
    expect(migration).toMatch(/INSERT INTO "PracticePlanningResourceMapping"[\s\S]*?FROM "GoogleCalendarSelection" AS selection/);
    expect(migration).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE)\b/i);
  });

  it("neutralisiert zuvor gespeicherte externe Kalendernamen ohne Tabellen zu entfernen", () => {
    expect(privacyMigration).toMatch(/UPDATE "GoogleCalendarSelection"[\s\S]*?SET "summary" = 'Google-Kalender'/);
    expect(privacyMigration).toMatch(/UPDATE "PracticePlanningResourceMapping"[\s\S]*?SET "display_name" = 'Google-Kalender'/);
    expect(privacyMigration).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE)\b/i);
  });
});