CREATE FUNCTION organization_chain_occurrences(document jsonb)
RETURNS TABLE(target text, location jsonb, reference jsonb) LANGUAGE sql IMMUTABLE AS $$
    WITH RECURSIVE nodes(value, path) AS (
        SELECT document, '[]'::jsonb WHERE document IS NOT NULL
        UNION ALL
        SELECT child.value, nodes.path || jsonb_build_array(
            jsonb_build_array(child.position, nodes.value->'id', nodes.value->'groupId',
                nodes.value->'taskKey', nodes.value->'personId', nodes.value->'templateId'))
        FROM nodes
        CROSS JOIN LATERAL (
            SELECT to_jsonb(member.key) AS position, member.value
            FROM jsonb_each(CASE WHEN jsonb_typeof(nodes.value) = 'object' THEN nodes.value END) member
            UNION ALL
            SELECT to_jsonb(item.ordinality), item.value
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(nodes.value) = 'array' THEN nodes.value END)
                WITH ORDINALITY AS item(value, ordinality)
        ) child
    )
    SELECT value->>'id', path, value FROM nodes
    WHERE value->>'kind' = 'chain' AND value->>'id' IS NOT NULL;
$$;

CREATE FUNCTION organization_chain_refs(document jsonb)
RETURNS TABLE(target text) LANGUAGE sql IMMUTABLE AS $$
    SELECT DISTINCT node.value->>'id'
    FROM jsonb_path_query(document, 'strict $.** ? (@.type() == "object")') AS node(value)
    WHERE node.value->>'kind' = 'chain' AND node.value->>'id' IS NOT NULL;
$$;

CREATE VIEW organization_chain_references AS
    SELECT r.target, 'Aufgabenpaket'::text AS location, g.id, g.name AS title, g.practice_id
    FROM "PracticeOrganizationGroup" g
    CROSS JOIN LATERAL organization_chain_refs(jsonb_build_array(g.content_refs, g.task_timings, g.replacement_rules)) r
    UNION ALL SELECT r.target, 'Organisationsvorlage', t.id, t.title, t.practice_id
    FROM "PracticeOrganizationTemplate" t CROSS JOIN LATERAL organization_chain_refs(t.structure) r
    UNION ALL SELECT r.target, 'Organisationsregel', org_rule.id, NULL, org_rule.practice_id
    FROM "PracticeOrganizationRule" org_rule CROSS JOIN LATERAL organization_chain_refs(org_rule.definition) r
    UNION ALL SELECT r.target, 'Aufgabenprofil', p.id, p.name, p.practice_id
    FROM "PracticePlanningPerson" p CROSS JOIN LATERAL organization_chain_refs(p.task_profile) r
    UNION ALL SELECT r.target, 'Gespeicherter Plan', p.id, p.title, p.practice_id
    FROM "PracticeOrganizationPlan" p CROSS JOIN LATERAL organization_chain_refs(p.snapshot) r;

CREATE FUNCTION organization_chain_guard_references() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    new_row jsonb := to_jsonb(NEW);
    old_row jsonb;
    reference record;
    locked boolean := false;
BEGIN
    IF TG_OP = 'UPDATE' THEN old_row := to_jsonb(OLD); END IF;
    IF new_row->TG_ARGV[0] IS NOT DISTINCT FROM old_row->TG_ARGV[0]
        AND new_row->>'practice_id' IS NOT DISTINCT FROM old_row->>'practice_id' THEN RETURN NEW; END IF;
    FOR reference IN
        SELECT DISTINCT added.target FROM (
            SELECT * FROM organization_chain_occurrences(new_row->TG_ARGV[0])
            EXCEPT SELECT * FROM organization_chain_occurrences(old_row->TG_ARGV[0])
            WHERE new_row->>'practice_id' = old_row->>'practice_id'
        ) added
    LOOP
        IF NOT locked THEN
            PERFORM work_process_lock(true);
            locked := true;
        END IF;
        IF NOT EXISTS (
                        SELECT 1 FROM "PracticeCaseChain" chain
                        WHERE chain.id = reference.target AND chain.practice_id = new_row->>'practice_id' AND chain.status = 'READY'
                            AND NOT EXISTS (
                                SELECT 1 FROM jsonb_path_query(chain.definition, 'strict $.steps[*]') step(value)
                                WHERE NOT EXISTS (
                                        SELECT 1 FROM "PracticeCatalogEntry" process
                                        WHERE process.id = step.value->>'catalogEntryId' AND process.practice_id = chain.practice_id
                                            AND process.archived_at IS NULL AND (process.is_catalog_active OR NOT process.is_current_version)
                                )
                            )
        ) THEN RAISE EXCEPTION 'work_process_unavailable: Die zugeordnete Prozesskettenfassung ist nicht einsatzbereit.'; END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE TRIGGER organization_chain_content_refs BEFORE INSERT OR UPDATE ON "PracticeOrganizationGroup"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('content_refs');
CREATE TRIGGER organization_chain_timing_refs BEFORE INSERT OR UPDATE ON "PracticeOrganizationGroup"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('task_timings');
CREATE TRIGGER organization_chain_replacement_refs BEFORE INSERT OR UPDATE ON "PracticeOrganizationGroup"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('replacement_rules');
CREATE TRIGGER organization_chain_refs BEFORE INSERT OR UPDATE ON "PracticeOrganizationTemplate"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('structure');
CREATE TRIGGER organization_chain_refs BEFORE INSERT OR UPDATE ON "PracticeOrganizationRule"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('definition');
CREATE TRIGGER organization_chain_refs BEFORE INSERT OR UPDATE ON "PracticePlanningPerson"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('task_profile');
CREATE TRIGGER organization_chain_refs BEFORE INSERT OR UPDATE ON "PracticeOrganizationPlan"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_references('snapshot');

CREATE FUNCTION organization_chain_guard_lifecycle() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status IS DISTINCT FROM NEW.status THEN PERFORM work_process_lock(true); END IF;
        RETURN NEW;
    END IF;
    PERFORM work_process_lock(true);
    IF EXISTS (SELECT 1 FROM organization_chain_references WHERE target = OLD.id) THEN
        RAISE EXCEPTION 'organization_chain_in_use: Die Prozesskettenfassung wird in der Praxisorganisation verwendet.';
    END IF;
    RETURN OLD;
END;
$$;

CREATE TRIGGER organization_chain_lifecycle BEFORE UPDATE OF status OR DELETE ON "PracticeCaseChain"
    FOR EACH ROW EXECUTE FUNCTION organization_chain_guard_lifecycle();