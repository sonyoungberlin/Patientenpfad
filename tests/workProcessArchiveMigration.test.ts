import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(join(process.cwd(), "prisma/migrations/20261230020000_archive_work_processes/migration.sql"), "utf8");
const versionMigration = readFileSync(join(process.cwd(), "prisma/migrations/20261231000000_reserve_deleted_catalog_versions/migration.sql"), "utf8");
const chainMigration = readFileSync(join(process.cwd(), "prisma/migrations/20270101000000_guard_organization_chain_references/migration.sql"), "utf8");

it("schuetzt Kettenverwendungen auch bei direktem DELETE und serialisiert neue Verwendungen mit der Deaktivierung", () => {
  expect(chainMigration).toContain("organization_chain_refs(p.snapshot)");
  expect(chainMigration).toContain("organization_chain_refs(jsonb_build_array(g.content_refs, g.task_timings, g.replacement_rules))");
  expect(chainMigration).toContain("RETURNS TABLE(target text, location jsonb, reference jsonb)");
  expect(chainMigration).toContain("WITH ORDINALITY AS item(value, ordinality)");
  expect(chainMigration).toMatch(/SELECT \* FROM organization_chain_occurrences\(new_row[\s\S]*?EXCEPT SELECT \* FROM organization_chain_occurrences\(old_row[\s\S]*?PERFORM work_process_lock\(true\);[\s\S]*?status = 'READY'/);
  expect(chainMigration).toMatch(/PERFORM work_process_lock\(true\);\s+IF EXISTS \(SELECT 1 FROM organization_chain_references WHERE target = OLD.id\)/);
  expect(chainMigration).toMatch(/CREATE TRIGGER organization_chain_lifecycle BEFORE UPDATE OF status OR DELETE ON "PracticeCaseChain"/);
});

it("serialisiert Veröffentlichungen ohne Isolationszwang und versioniert die Sperre nur bei Archivänderungen", () => {
  const lock = migration.split("CREATE FUNCTION work_process_lock(")[1].split("$$;")[0];
  expect(lock).toContain("advance_revision boolean DEFAULT false");
  expect(lock).toMatch(/IF advance_revision THEN\s+UPDATE "WorkProcessArchiveFence" SET revision = revision \+ 1 WHERE id;\s+ELSE\s+PERFORM id FROM "WorkProcessArchiveFence" WHERE id FOR UPDATE;/);
  expect(lock).toContain("IF NOT FOUND THEN");
  expect(lock).not.toContain("transaction_isolation");
  expect(migration).toMatch(/CREATE TRIGGER work_process_source BEFORE INSERT OR UPDATE ON "PracticeCatalogEntry"\s+FOR EACH ROW EXECUTE FUNCTION work_process_guard_source\(\);/);
});

it("prüft neue abgeleitete Planreferenzen mit demselben Extraktor wie die Löschprüfung", () => {
  expect(migration).toContain("work_process_json_refs(p.snapshot, true)");
  expect(migration).toContain("work_process_guard_references('snapshot', 'true')");
  expect(migration).toContain("include_derived boolean := COALESCE(TG_ARGV[1]::boolean, false)");
  expect(migration).toMatch(/work_process_json_refs\(new_row->TG_ARGV\[0\], include_derived\)\s+EXCEPT ALL SELECT \* FROM work_process_json_refs\(old_row->TG_ARGV\[0\], include_derived\)/);
  expect(migration).toMatch(/PERFORM work_process_lock\(\);\s+locked := true;\s+END IF;\s+IF \(reference.kind = 'published' AND NOT EXISTS/);
});

it("reserviert jede gelöschte Fassung idempotent vor dem Löschen, auch für die alte Anwendung", () => {
  expect(versionMigration).toContain('PRIMARY KEY ("catalog_case_id", "version")');
  expect(versionMigration).toMatch(/CREATE FUNCTION work_process_reserve_deleted_version\(\)[\s\S]*?SECURITY DEFINER[\s\S]*?PERFORM public\.work_process_lock\(\);[\s\S]*?INSERT INTO public\."DeletedPracticeCatalogVersion"[\s\S]*?VALUES \(OLD\.practice_id, OLD\.catalog_case_id, OLD\.version\)[\s\S]*?ON CONFLICT \(catalog_case_id, version\) DO NOTHING/);
  expect(versionMigration).toMatch(/CREATE TRIGGER work_process_version_tombstone\s+BEFORE DELETE ON "PracticeCatalogEntry"\s+FOR EACH ROW EXECUTE FUNCTION public\.work_process_reserve_deleted_version\(\);/);
});

it("serialisiert Inserts und hebt auch eine von älterem Publish-Code berechnete Nummer an", () => {
  expect(versionMigration).toMatch(/CREATE FUNCTION work_process_guard_version\(\)[\s\S]*?SECURITY DEFINER[\s\S]*?PERFORM public\.work_process_lock\(\);[\s\S]*?SELECT GREATEST\([\s\S]*?MAX\(version\).*?PracticeCatalogEntry[\s\S]*?MAX\(version\).*?DeletedPracticeCatalogVersion[\s\S]*?NEW\.version := GREATEST\(NEW\.version, next_available_version\);/);
  expect(versionMigration).toMatch(/CREATE TRIGGER work_process_version_reservation\s+BEFORE INSERT ON "PracticeCatalogEntry"\s+FOR EACH ROW EXECUTE FUNCTION public\.work_process_guard_version\(\);/);
});

it("rekonstruiert keine Fassungsnummern aus der Bestandsbibliothek", () => {
  expect(versionMigration).not.toMatch(/INSERT\s+INTO\s+public\."DeletedPracticeCatalogVersion"\s*\([\s\S]*?\)\s*SELECT/i);
  expect(versionMigration).not.toMatch(/UPDATE\s+public\."PracticeCatalogEntry"|DELETE\s+FROM\s+public\."PracticeCatalogEntry"/i);
});