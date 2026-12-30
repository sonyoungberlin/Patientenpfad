ALTER TABLE "LibraryCaseProfile" ADD COLUMN "archived_at" TIMESTAMP(3);
ALTER TABLE "WorkflowSession" ADD COLUMN "archived_at" TIMESTAMP(3);
ALTER TABLE "PracticeCatalogEntry" ADD COLUMN "archived_at" TIMESTAMP(3);

CREATE TABLE "DeletedLibraryCaseProfile" (
    "id" TEXT NOT NULL PRIMARY KEY
);

CREATE TABLE "WorkProcessArchiveFence" (
    "id" BOOLEAN NOT NULL DEFAULT true PRIMARY KEY CHECK ("id"),
    "revision" BIGINT NOT NULL DEFAULT 0
);
INSERT INTO "WorkProcessArchiveFence" ("id") VALUES (true);

CREATE FUNCTION work_process_lock(advance_revision boolean DEFAULT false) RETURNS void LANGUAGE plpgsql VOLATILE AS $$
BEGIN
    IF advance_revision THEN
        UPDATE "WorkProcessArchiveFence" SET revision = revision + 1 WHERE id;
    ELSE
        PERFORM id FROM "WorkProcessArchiveFence" WHERE id FOR UPDATE;
    END IF;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'work_process_archive_fence_missing';
    END IF;
END;
$$;

CREATE FUNCTION work_process_json_refs(document jsonb, include_derived boolean DEFAULT false)
RETURNS TABLE(kind text, target text) LANGUAGE sql IMMUTABLE AS $$
    SELECT reference.kind, reference.target
    FROM jsonb_path_query(document, 'strict $.** ? (@.type() == "object")') AS node(value)
    CROSS JOIN LATERAL (VALUES
        (CASE node.value->>'kind' WHEN 'process' THEN 'published' WHEN 'case-profile' THEN 'template' END, node.value->>'id'),
        ('published', node.value->>'catalogEntryId'),
        ('published', CASE WHEN node.value ? 'standards' AND node.value ? 'version' THEN node.value->>'processId' END),
        ('published', node.value->>'standardEntryId'),
        ('published', CASE WHEN include_derived THEN substring(node.value->>'taskKey' FROM '^.+:package:process:(.+)$') END),
        ('template', CASE WHEN include_derived THEN substring(node.value->>'taskKey' FROM '^.+:package:case-profile:(.+)$') END)
    ) AS reference(kind, target)
    WHERE reference.kind IS NOT NULL AND reference.target IS NOT NULL;
$$;

CREATE VIEW work_process_references AS
    SELECT 'template' AS kind, source.target, 'Entwurf' AS location, w.id, w.title, w.owner_practice_id AS practice_id
    FROM "WorkflowSession" w CROSS JOIN LATERAL (VALUES (w.case_profile_id), (w.process_snapshot->>'caseProfileId')) source(target)
    WHERE source.target IS NOT NULL
    UNION ALL SELECT 'template', source.target, 'Veröffentlichte Fassung', c.id, c.title, c.practice_id
    FROM "PracticeCatalogEntry" c CROSS JOIN LATERAL (VALUES (c.source_case_profile_id), (c.snapshot->>'caseProfileId')) source(target)
    WHERE source.target IS NOT NULL
    UNION ALL SELECT 'published', source_catalog_entry_id, 'Überarbeitungsentwurf', id, title, owner_practice_id
    FROM "WorkflowSession" WHERE source_catalog_entry_id IS NOT NULL
    UNION ALL SELECT 'draft', source_session_id, 'Veröffentlichte Fassung', id, title, practice_id
    FROM "PracticeCatalogEntry" WHERE source_session_id IS NOT NULL
    UNION ALL SELECT r.kind, r.target, 'Prozesskette', c.id, c.name, c.practice_id
    FROM "PracticeCaseChain" c CROSS JOIN LATERAL work_process_json_refs(c.definition) r
    UNION ALL SELECT r.kind, r.target, 'Aufgabenpaket', g.id, g.name, g.practice_id
    FROM "PracticeOrganizationGroup" g CROSS JOIN LATERAL work_process_json_refs(to_jsonb(g)) r
    UNION ALL SELECT r.kind, r.target, 'Organisationsvorlage', t.id, t.title, t.practice_id
    FROM "PracticeOrganizationTemplate" t CROSS JOIN LATERAL work_process_json_refs(t.structure) r
    UNION ALL SELECT r.kind, r.target, 'Organisationsregel', r0.id, NULL, r0.practice_id
    FROM "PracticeOrganizationRule" r0 CROSS JOIN LATERAL work_process_json_refs(r0.definition) r
    UNION ALL SELECT r.kind, r.target, 'Aufgabenprofil', p.id, p.name, p.practice_id
    FROM "PracticePlanningPerson" p CROSS JOIN LATERAL work_process_json_refs(p.task_profile) r
    UNION ALL SELECT r.kind, r.target, 'Gespeicherter Plan', p.id, p.title, p.practice_id
    FROM "PracticeOrganizationPlan" p CROSS JOIN LATERAL work_process_json_refs(p.snapshot, true) r;

CREATE FUNCTION work_process_guard_references() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    new_row jsonb := to_jsonb(NEW);
    old_row jsonb;
    reference record;
    include_derived boolean := COALESCE(TG_ARGV[1]::boolean, false);
    locked boolean := false;
BEGIN
    IF TG_OP = 'UPDATE' THEN old_row := to_jsonb(OLD); END IF;
    IF new_row->TG_ARGV[0] IS NOT DISTINCT FROM old_row->TG_ARGV[0] THEN RETURN NEW; END IF;
    FOR reference IN
        SELECT * FROM work_process_json_refs(new_row->TG_ARGV[0], include_derived)
        EXCEPT ALL SELECT * FROM work_process_json_refs(old_row->TG_ARGV[0], include_derived)
    LOOP
        IF NOT locked THEN
            PERFORM work_process_lock();
            locked := true;
        END IF;
        IF (reference.kind = 'published' AND NOT EXISTS (
            SELECT 1 FROM "PracticeCatalogEntry" WHERE id = reference.target AND practice_id = new_row->>'practice_id' AND archived_at IS NULL
        )) OR (reference.kind = 'template' AND (
            EXISTS (SELECT 1 FROM "DeletedLibraryCaseProfile" WHERE id = reference.target) OR
            EXISTS (SELECT 1 FROM "LibraryCaseProfile" WHERE id = reference.target AND archived_at IS NOT NULL)
        )) THEN
            RAISE EXCEPTION 'work_process_unavailable: Ein zugeordneter Arbeitsprozess ist nicht mehr verfügbar.';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE TRIGGER work_process_references BEFORE INSERT OR UPDATE ON "PracticeCaseChain"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('definition');
CREATE TRIGGER work_process_references BEFORE INSERT OR UPDATE ON "PracticeOrganizationGroup"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('content_refs');
CREATE TRIGGER work_process_timing_references BEFORE INSERT OR UPDATE ON "PracticeOrganizationGroup"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('task_timings');
CREATE TRIGGER work_process_replacement_references BEFORE INSERT OR UPDATE ON "PracticeOrganizationGroup"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('replacement_rules');
CREATE TRIGGER work_process_references BEFORE INSERT OR UPDATE ON "PracticeOrganizationTemplate"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('structure');
CREATE TRIGGER work_process_references BEFORE INSERT OR UPDATE ON "PracticeOrganizationRule"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('definition');
CREATE TRIGGER work_process_references BEFORE INSERT OR UPDATE ON "PracticePlanningPerson"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('task_profile');
CREATE TRIGGER work_process_references BEFORE INSERT OR UPDATE ON "PracticeOrganizationPlan"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_references('snapshot', 'true');

CREATE FUNCTION work_process_guard_source() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    new_row jsonb := to_jsonb(NEW);
    old_row jsonb;
    template_id text;
    parent_id text;
BEGIN
    IF TG_OP = 'UPDATE' THEN old_row := to_jsonb(OLD); END IF;
    IF TG_TABLE_NAME = 'LibraryCaseProfile' THEN
        PERFORM work_process_lock();
        IF EXISTS (SELECT 1 FROM "DeletedLibraryCaseProfile" WHERE id = NEW.id) OR (
            old_row->>'archived_at' IS NOT NULL AND
            (old_row - 'updatedAt' - 'archived_at') IS DISTINCT FROM (new_row - 'updatedAt' - 'archived_at')
        ) THEN RAISE EXCEPTION 'work_process_unavailable: Diese Vorlage kann nicht bearbeitet werden.'; END IF;
        RETURN NEW;
    END IF;

    IF TG_TABLE_NAME = 'WorkflowSession' THEN
        IF old_row->>'archived_at' IS NOT NULL AND
            (old_row - 'updatedAt' - 'archived_at') IS DISTINCT FROM (new_row - 'updatedAt' - 'archived_at')
        THEN RAISE EXCEPTION 'work_process_unavailable: Dieser Entwurf ist archiviert.'; END IF;
        IF new_row->>'case_profile_id' IS DISTINCT FROM old_row->>'case_profile_id' THEN
            template_id := new_row->>'case_profile_id';
        END IF;
        IF new_row->'process_snapshot'->>'processKind' = 'practice-workflow' AND
            (new_row->'process_snapshot'->>'caseProfileId') IS DISTINCT FROM (old_row->'process_snapshot'->>'caseProfileId')
        THEN
            IF new_row->>'case_profile_id' IS NOT NULL AND
                (new_row->>'case_profile_id') IS DISTINCT FROM (new_row->'process_snapshot'->>'caseProfileId')
            THEN RAISE EXCEPTION 'work_process_unavailable: Die Ausgangsvorlage eines Entwurfs kann nicht ausgetauscht werden.'; END IF;
            template_id := new_row->'process_snapshot'->>'caseProfileId';
        END IF;
        IF new_row->>'source_catalog_entry_id' IS DISTINCT FROM old_row->>'source_catalog_entry_id' THEN
            parent_id := new_row->>'source_catalog_entry_id';
        END IF;
    ELSE
        IF TG_OP = 'UPDATE' THEN RETURN NEW; END IF;
        PERFORM work_process_lock();
        IF NEW.source_session_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM "WorkflowSession" WHERE id = NEW.source_session_id AND owner_practice_id = NEW.practice_id AND archived_at IS NULL
        ) THEN RAISE EXCEPTION 'work_process_unavailable: Der Entwurf ist nicht mehr verfügbar.'; END IF;
        template_id := NEW.source_case_profile_id;
    END IF;

    IF template_id IS NOT NULL OR parent_id IS NOT NULL THEN PERFORM work_process_lock(); END IF;
    IF template_id IS NOT NULL AND (
        EXISTS (SELECT 1 FROM "DeletedLibraryCaseProfile" WHERE id = template_id) OR
        (TG_TABLE_NAME = 'WorkflowSession' AND parent_id IS NULL AND
            EXISTS (SELECT 1 FROM "LibraryCaseProfile" WHERE id = template_id AND archived_at IS NOT NULL))
    ) THEN RAISE EXCEPTION 'work_process_unavailable: Diese Vorlage ist nicht mehr verfügbar.'; END IF;
    IF parent_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "PracticeCatalogEntry" WHERE id = parent_id AND practice_id = new_row->>'owner_practice_id' AND archived_at IS NULL
    ) THEN RAISE EXCEPTION 'work_process_unavailable: Die Ausgangsfassung ist nicht mehr verfügbar.'; END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER work_process_source BEFORE INSERT OR UPDATE ON "WorkflowSession"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_source();
CREATE TRIGGER work_process_source BEFORE INSERT OR UPDATE ON "PracticeCatalogEntry"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_source();
CREATE TRIGGER work_process_source BEFORE INSERT OR UPDATE ON "LibraryCaseProfile"
    FOR EACH ROW EXECUTE FUNCTION work_process_guard_source();