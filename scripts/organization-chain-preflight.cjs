const { createHash } = require("node:crypto");
const { readdirSync, readFileSync } = require("node:fs");
const { Client } = require("pg");

const migration = "20270101000000_guard_organization_chain_references";
const documents = [
  ["taskPackages", "PracticeOrganizationGroup", "jsonb_build_array(content_refs, task_timings, replacement_rules)"],
  ["templates", "PracticeOrganizationTemplate", "structure"],
  ["rules", "PracticeOrganizationRule", "definition"],
  ["profiles", "PracticePlanningPerson", "task_profile"],
  ["plans", "PracticeOrganizationPlan", "snapshot"],
];
const tables = [...documents.map(([, table]) => table), "PracticeCaseChain", "PracticeCatalogEntry", "WorkProcessArchiveFence", "_prisma_migrations"];
let phase = "Ziel und SQL-Quellen";

async function main() {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.PREFLIGHT_ENVIRONMENT !== "production" || !url.hostname.endsWith(".neon.tech") || !url.hostname.includes("-pooler.")) {
    throw new Error("Unverified production pooler");
  }
  const local = new Map(readdirSync("prisma/migrations", { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .map(({ name }) => [name, createHash("sha256").update(readFileSync(`prisma/migrations/${name}/migration.sql`)).digest("hex")]));
  const schema = url.searchParams.get("schema") ?? "public";
  if (schema !== "public") throw new Error("Unexpected schema");
  const urlForPg = new URL(url);
  for (const key of ["schema", "pgbouncer", "sslmode", "sslcert", "sslkey", "sslrootcert"]) urlForPg.searchParams.delete(key);
  const client = new Client({ connectionString: urlForPg.href, ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 10000, query_timeout: 12000 });
  const query = async (parts, ...values) => {
    const text = parts.reduce((sql, part, index) => sql + (index ? `$${index}` : "") + part, "");
    return (await client.query(text, values)).rows;
  };
  try {
    phase = "Verbindung und Nur-Lese-Transaktion";
    await client.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = await (async () => {
      await query`SET LOCAL statement_timeout = '8s'`;
      await query`SET LOCAL lock_timeout = '2s'`;
      await query`SET LOCAL idle_in_transaction_session_timeout = '15s'`;
      await query`SET LOCAL search_path = public, pg_catalog`;
      const [target] = await query`SELECT current_database() AS database, current_user AS role,
        current_setting('server_version') AS version, current_setting('transaction_read_only') = 'on' AS read_only,
        current_schema() AS schema, pg_backend_pid() AS backend`;
      const targetMatches = target.database === decodeURIComponent(url.pathname.slice(1)) && target.role === decodeURIComponent(url.username) &&
        target.schema === schema && target.read_only;
      if (!targetMatches) throw new Error("Connection target mismatch");
      phase = "Migrationshistorie";
      const history = await query`SELECT migration_name AS name, checksum, finished_at IS NOT NULL AS finished,
        rolled_back_at IS NOT NULL AS rolled_back FROM public._prisma_migrations ORDER BY started_at`;
      const applied = new Map(history.filter(({ finished, rolled_back }) => finished && !rolled_back).map(({ name, checksum }) => [name, checksum]));
      phase = "Schema und Tabellenrechte";
      const columns = await query`SELECT c.table_name AS relation, c.column_name, c.data_type, c.udt_name
        FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = ANY(${tables}::text[]) AND
        c.column_name IN ('content_refs', 'task_timings', 'replacement_rules', 'structure', 'definition', 'task_profile', 'snapshot',
          'practice_id', 'id', 'status', 'source_chain_id', 'archived_at', 'is_catalog_active', 'is_current_version', 'revision', 'name', 'title')
        ORDER BY c.table_name, c.column_name`;
      const objects = await query`SELECT c.relname AS relation, pg_has_role(c.relowner, 'USAGE') AS owner_role,
        has_table_privilege(c.oid, 'TRIGGER') AS can_create_trigger,
        has_table_privilege(c.oid, 'SELECT') AS can_select, has_table_privilege(c.oid, 'INSERT') AS can_insert,
        has_table_privilege(c.oid, 'UPDATE') AS can_update, c.relrowsecurity AS row_security,
        CASE WHEN c.relkind = 'r' THEN pg_total_relation_size(c.oid) END AS total_bytes
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = ANY(${tables}::text[]) ORDER BY relation`;
      phase = "Trigger und Fremdschluessel";
      const triggers = await query`SELECT c.relname AS relation, t.tgname AS name, t.tgenabled::text AS enabled,
        pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal
        AND c.relname = ANY(${tables}::text[]) ORDER BY relation, name`;
      const foreignKeys = await query`SELECT conrelid::regclass::text AS relation, conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE contype = 'f' AND (conrelid = 'public."PracticeCaseChain"'::regclass OR confrelid = 'public."PracticeCaseChain"'::regclass)
        ORDER BY name`;
      phase = "Archiv-Fence und Zielobjekte";
      const [dependencies] = await query`SELECT to_regprocedure('public.work_process_lock(boolean)')::text AS fence_function,
        pg_get_functiondef(to_regprocedure('public.work_process_lock(boolean)')) AS fence_definition,
        has_function_privilege(to_regprocedure('public.work_process_lock(boolean)'), 'EXECUTE') AS can_execute_fence,
        has_schema_privilege('public', 'CREATE') AS can_create_in_schema,
        to_regclass('public.organization_chain_references') IS NOT NULL AS target_view_exists,
        to_regprocedure('public.organization_chain_refs(jsonb)') IS NOT NULL AS target_extractor_exists,
        to_regprocedure('public.organization_chain_occurrences(jsonb)') IS NOT NULL AS target_occurrence_extractor_exists,
        to_regprocedure('public.organization_chain_guard_references()') IS NOT NULL AS target_reference_guard_exists,
        to_regprocedure('public.organization_chain_guard_lifecycle()') IS NOT NULL AS target_lifecycle_guard_exists`;
      const [fence] = await query`SELECT count(*)::int AS rows, count(*) FILTER (WHERE id)::int AS active_rows
        FROM public."WorkProcessArchiveFence"`;
      phase = "Kettenschritte";
      const [chainPins] = await query`SELECT count(*)::int AS ready_steps,
        count(*) FILTER (WHERE process.id IS NULL OR process.practice_id <> chain.practice_id
          OR process.archived_at IS NOT NULL OR (NOT process.is_catalog_active AND process.is_current_version))::int AS invalid_ready_steps
        FROM public."PracticeCaseChain" chain
        CROSS JOIN LATERAL jsonb_path_query(chain.definition, 'strict $.steps[*]') step(value)
        LEFT JOIN public."PracticeCatalogEntry" process ON process.id = step.value->>'catalogEntryId'
        WHERE chain.status::text = 'READY'`;
      const inventory = {};
      for (const [label, table, document] of documents) {
        phase = `Bestand: ${label}`;
        const [fingerprint] = (await client.query(`SELECT count(*)::int AS rows,
          encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(to_jsonb(d)::text, 'UTF8')), 'hex'), '' ORDER BY d.id COLLATE "C"), ''), 'UTF8')), 'hex') AS sha256
          FROM public."${table}" d`)).rows;
        const [references] = (await client.query(`SELECT count(*)::int AS chain_refs,
          count(*) FILTER (WHERE c.id IS NULL)::int AS missing_chain,
          count(*) FILTER (WHERE c.id IS NOT NULL AND c.practice_id <> d.practice_id)::int AS foreign_chain,
          count(*) FILTER (WHERE c.id IS NOT NULL AND c.status::text <> 'READY')::int AS not_ready
          FROM public."${table}" d CROSS JOIN LATERAL (
            SELECT DISTINCT node->>'id' AS target FROM jsonb_path_query(${document}, 'strict $.** ? (@.type() == "object")') node
            WHERE node->>'kind' = 'chain' AND node->>'id' IS NOT NULL
          ) r LEFT JOIN public."PracticeCaseChain" c ON c.id = r.target`)).rows;
        inventory[label] = { ...fingerprint, ...references };
      }
      const [connection] = await query`SELECT pg_backend_pid() AS backend`;
      if (connection.backend !== target.backend) throw new Error("Unstable transaction backend");
      return {
        targetMatches, postgres: target.version, readOnly: target.read_only, sameBackend: connection.backend === target.backend,
        migration, localChecksum: local.get(migration), productionEntry: history.filter(({ name }) => name === migration),
        pending: [...local.keys()].filter((name) => !applied.has(name)),
        missingSources: [...applied.keys()].filter((name) => !local.has(name)),
        checksumMismatches: [...applied].filter(([name, checksum]) => local.has(name) && local.get(name) !== checksum).map(([name]) => name),
        unfinished: history.filter(({ finished, rolled_back }) => !finished && !rolled_back).map(({ name }) => name),
        dependencyMigrations: [...applied].filter(([name]) => name === "20261230020000_archive_work_processes" || name === "20261231000000_reserve_deleted_catalog_versions"),
        dependencies, fence, columns, objects, triggers, foreignKeys, chainPins, inventory,
      };
    })();
    await client.query("ROLLBACK");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  const code = error?.code ?? error?.errorCode;
  console.error(`Preflight fehlgeschlagen [${phase}] (${typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : "Pruefung oder Verbindung"}).`);
  process.exitCode = 1;
});