const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { setTimeout: delay } = require("node:timers/promises");
const { Client } = require("pg");

const migrations = ["20261230020000_archive_work_processes", "20261231000000_reserve_deleted_catalog_versions",
  "20270101000000_guard_organization_chain_references"];
const fixtures = `
  CREATE TABLE "LibraryCaseProfile" (id text PRIMARY KEY);
  CREATE TABLE "WorkflowSession" (id text PRIMARY KEY, title text, owner_practice_id text, case_profile_id text,
      process_snapshot jsonb, source_catalog_entry_id text);
  CREATE TABLE "PracticeCatalogEntry" (id text PRIMARY KEY, title text, practice_id text NOT NULL,
      source_case_profile_id text, snapshot jsonb, source_session_id text, catalog_case_id text NOT NULL,
      version integer NOT NULL, is_catalog_active boolean NOT NULL, is_current_version boolean NOT NULL);
  CREATE TABLE "PracticeCaseChain" (id text PRIMARY KEY, name text, practice_id text NOT NULL, status text NOT NULL,
      definition jsonb, source_chain_id text REFERENCES "PracticeCaseChain" ON DELETE SET NULL);
  CREATE TABLE "PracticeCaseChainEntryApproval" (chain_id text REFERENCES "PracticeCaseChain" ON DELETE CASCADE);
  CREATE TABLE "PracticeCaseChainConnectionApproval" (source_chain_id text REFERENCES "PracticeCaseChain" ON DELETE CASCADE,
      target_chain_id text REFERENCES "PracticeCaseChain" ON DELETE CASCADE);
  CREATE TABLE "PracticeOrganizationGroup" (id text PRIMARY KEY, name text, practice_id text NOT NULL,
      content_refs jsonb, task_timings jsonb, replacement_rules jsonb);
  CREATE TABLE "PracticeOrganizationTemplate" (id text PRIMARY KEY, title text, practice_id text NOT NULL, structure jsonb);
  CREATE TABLE "PracticeOrganizationRule" (id text PRIMARY KEY, practice_id text NOT NULL, definition jsonb);
  CREATE TABLE "PracticePlanningPerson" (id text PRIMARY KEY, name text, practice_id text NOT NULL, task_profile jsonb);
  CREATE TABLE "PracticeOrganizationPlan" (id text PRIMARY KEY, title text, practice_id text NOT NULL, snapshot jsonb);
`;
const chain = (id, stepId) => ({ kind: "chain", id, ...(stepId ? { stepId } : {}) });
const plan = (id) => ({ variants: [{ tasks: [chain(id)] }], baseline: { tasks: [chain(id, "first")] } });
const unavailable = /work_process_unavailable/;
const inUse = /organization_chain_in_use/;

async function setup(client) {
  const { rows: [state] } = await client.query(`SELECT current_database() AS database, inet_server_addr()::text AS address,
    EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
    OR EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace) AS occupied`);
  assert.equal(state.database, "organization_chain_test");
  assert.ok(state.address && !state.occupied, "Run only in the empty disposable test database");
  await client.query("BEGIN");
  try {
    await client.query(fixtures);
    await client.query(readFileSync(`prisma/migrations/${migrations[0]}/migration.sql`, "utf8"));
    await client.query(readFileSync(`prisma/migrations/${migrations[1]}/migration.sql`, "utf8"));
    await client.query(`INSERT INTO "PracticeCatalogEntry" (id, practice_id, catalog_case_id, version, is_catalog_active,
      is_current_version) VALUES ('pin', 'practice', 'case', 1, true, true)`);
    await client.query(`INSERT INTO "PracticeCaseChain" VALUES
      ('history', 'history', 'practice', 'READY', '{"steps":[{"catalogEntryId":"pin"}]}', null)`);
    await client.query(`INSERT INTO "PracticeOrganizationGroup" VALUES ('legacy', 'legacy', 'practice', $1, '[]', '[]'),
      ('history', 'history', 'practice', $2, '[]', '[]')`, [JSON.stringify([{ kind: "process", id: "pin" }]), JSON.stringify([chain("history")])]);
    await client.query(`INSERT INTO "PracticeOrganizationPlan" (id, practice_id, snapshot) VALUES ('history', 'practice', $1)`, [JSON.stringify(plan("history"))]);
    await client.query(`INSERT INTO "PracticePlanningPerson" (id, practice_id, task_profile) VALUES ('history', 'practice', $1)`,
      [JSON.stringify({ chainExceptions: [{ groupId: "history", chain: chain("history"), stepIds: ["first"] }] })]);
    const before = await contents(client);
    await client.query(readFileSync(`prisma/migrations/${migrations[2]}/migration.sql`, "utf8"));
    assert.deepEqual(await contents(client), before, "Migration preserves stored JSON byte-for-byte in its text representation");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function contents(client) {
  return (await client.query(`SELECT id, content_refs::text AS value FROM "PracticeOrganizationGroup"
    UNION ALL SELECT id, snapshot::text FROM "PracticeOrganizationPlan"
    UNION ALL SELECT id, task_profile::text FROM "PracticePlanningPerson" ORDER BY id, value`)).rows;
}

const updateGroup = (client, content) => client.query(`UPDATE "PracticeOrganizationGroup" SET content_refs = $1 WHERE id = 'history'`,
  [JSON.stringify(content)]);
const deactivate = (client, id) => client.query(`UPDATE "PracticeCaseChain" SET status = 'DEACTIVATED' WHERE id = $1`, [id]);
const remove = (client, id) => client.query(`DELETE FROM "PracticeCaseChain" WHERE id = $1`, [id]);
const save = (client, id, practice = "practice") => client.query(`INSERT INTO "PracticeOrganizationPlan" (id, practice_id, snapshot)
  VALUES ($1, $2, $3)`, [id, practice, JSON.stringify(plan(id))]);

async function seed(client, id, pin = "pin") {
  await client.query(`INSERT INTO "PracticeCaseChain" (id, name, practice_id, status, definition) VALUES ($1, $1, 'practice', 'READY', $2)`,
    [id, JSON.stringify({ steps: [{ catalogEntryId: pin }] })]);
}

async function checkHistory(client) {
  await deactivate(client, "history");
  const before = await contents(client);
  await updateGroup(client, [chain("history")]);
  await assert.rejects(updateGroup(client, [chain("history"), chain("history")]), unavailable);
  await assert.rejects(updateGroup(client, [chain("history", "second")]), unavailable);
  await assert.rejects(client.query(`UPDATE "PracticePlanningPerson" SET task_profile = jsonb_set(task_profile,
    '{chainExceptions,0,groupId}', '"another-group"') WHERE id = 'history'`), unavailable);
  await assert.rejects(client.query(`INSERT INTO "PracticeOrganizationPlan" (id, practice_id, snapshot)
    SELECT 'copy', practice_id, snapshot FROM "PracticeOrganizationPlan" WHERE id = 'history'`), unavailable);
  await assert.rejects(remove(client, "history"), inUse);
  assert.deepEqual(await contents(client), before);
  await updateGroup(client, []);
  await client.query(`DELETE FROM "PracticePlanningPerson" WHERE id = 'history'`);
  await assert.rejects(remove(client, "history"), inUse);
  await client.query(`UPDATE "PracticeOrganizationPlan" SET snapshot = snapshot - 'variants' WHERE id = 'history'`);
  await assert.rejects(remove(client, "history"), inUse);
  await client.query(`DELETE FROM "PracticeOrganizationPlan" WHERE id = 'history'`);
  await remove(client, "history");
  await seed(client, "foreign");
  await assert.rejects(save(client, "foreign", "another-practice"), unavailable);
  for (const id of ["archived", "missing"]) await seed(client, id);
  await client.query(`UPDATE "PracticeCatalogEntry" SET archived_at = now() WHERE id = 'pin'`);
  await assert.rejects(save(client, "archived"), unavailable);
  await client.query(`DELETE FROM "PracticeCatalogEntry" WHERE id = 'pin'`);
  await assert.rejects(save(client, "missing"), unavailable);
  await client.query(`INSERT INTO "PracticeCatalogEntry" (id, practice_id, catalog_case_id, version, is_catalog_active,
    is_current_version) VALUES ('pin', 'practice', 'case', 1, true, true)`);
}

async function race(observer, first, second, isolation, action, saveFirst) {
  const id = `${isolation}-${action}-${saveFirst}`;
  await seed(observer, id);
  const lifecycle = action === "delete" ? remove : deactivate;
  for (const client of [first, second]) {
    await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    await client.query(`SET LOCAL lock_timeout = '4s'; SET LOCAL statement_timeout = '6s'`);
    await client.query(`SELECT status FROM "PracticeCaseChain" WHERE id = $1`, [id]);
  }
  await (saveFirst ? save : lifecycle)(first, id);
  const pending = (saveFirst ? lifecycle : save)(second, id).then(() => null, (error) => error);
  const deadline = Date.now() + 2500;
  let blocked = false;
  while (!blocked && Date.now() < deadline) {
    const { rows: [state] } = await observer.query(`SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS blocked`,
      [first.processID, second.processID]);
    blocked = state.blocked;
    if (!blocked) await delay(25);
  }
  if (!blocked) {
    await first.query("ROLLBACK");
    await pending;
    assert.fail(`${id}: sessions did not contend on a PostgreSQL lock`);
  }
  await first.query("COMMIT");
  const error = await pending;
  if (isolation === "SERIALIZABLE") assert.equal(error?.code, "40001", id);
  else if (!saveFirst) assert.match(error?.message ?? "", unavailable, id);
  else if (action === "delete") assert.match(error?.message ?? "", inUse, id);
  else assert.equal(error, null, id);
  await second.query(error ? "ROLLBACK" : "COMMIT");
  const { rows: [state] } = await observer.query(`SELECT
    (SELECT status FROM "PracticeCaseChain" WHERE id = $1) AS status,
    (SELECT snapshot FROM "PracticeOrganizationPlan" WHERE id = $1) AS snapshot`, [id]);
  assert.deepEqual(state.snapshot, saveFirst ? plan(id) : null, id);
  assert.equal(state.status, !saveFirst && action === "delete" ? null
    : action === "deactivate" && (!saveFirst || isolation === "READ COMMITTED") ? "DEACTIVATED" : "READY", id);
  if (!saveFirst && action === "deactivate") assert.equal((await remove(observer, id)).rowCount, 1);
  console.log(`PASS ${id}`);
}

async function main() {
  const port = Number(process.env.ORGANIZATION_CHAIN_TEST_PORT);
  assert.ok(Number.isInteger(port) && port > 1024 && port <= 65535, "Set the loopback port of the disposable synthetic database");
  const clients = Array.from({ length: 3 }, () => new Client({ host: "127.0.0.1", port, user: "postgres",
    password: "synthetic-only", database: "organization_chain_test", ssl: false, connectionTimeoutMillis: 3000, query_timeout: 9000 }));
  const [observer, first, second] = clients;
  try {
    await Promise.all(clients.map((client) => client.connect()));
    await setup(observer);
    await checkHistory(observer);
    console.log("PASS history, duplicate use, profile context, pins and practice isolation");
    for (const isolation of ["READ COMMITTED", "SERIALIZABLE"]) {
      for (const action of ["delete", "deactivate"]) {
        for (const saveFirst of [true, false]) await race(observer, first, second, isolation, action, saveFirst);
      }
    }
  } finally {
    await Promise.allSettled(clients.map((client) => client.end()));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});