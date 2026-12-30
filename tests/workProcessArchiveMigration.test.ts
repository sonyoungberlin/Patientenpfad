import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(join(process.cwd(), "prisma/migrations/20261230020000_archive_work_processes/migration.sql"), "utf8");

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