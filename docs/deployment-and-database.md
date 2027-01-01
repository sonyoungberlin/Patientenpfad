# Deployment and Production Database

This runbook records the project's deployment and database practices, including
verified historical incidents. Deployment status and database configuration can
change; verify them for each release rather than treating historical results as
current state.

## Release flow

1. Develop and test in the GitHub Codespace.
2. Check the working tree and branch, fetch and compare with `origin/main`, and
   confirm the release contains the intended changes.
3. Do not commit, push, or trigger a Production deployment without the user's
   explicit approval. After approval, push the approved release to GitHub
   `main`.
4. The existing GitHub-to-Vercel integration starts a Production deployment
   automatically. Confirm the deployment is `Ready` and its commit SHA matches
   the release. Do not assume that a successful push means deployment succeeded.

The repository's Vercel build command is `next build` (`vercel-build` in
`package.json`). It does **not** run Prisma migrations. The repository has
manual migration scripts, but their presence does not cause migrations to run
automatically.

## Infrastructure boundaries

Use the existing GitHub repository, Vercel project, and Neon PostgreSQL
database. Do not independently create another database, Vercel project, or
development environment. Do not run `vercel link` or `vercel env pull`, or
independently modify `.env` files, credentials, or deployment configuration.
Explain proposed infrastructure changes and obtain the user's approval before
making them.

Do not run database migrations or resets, or change authentication or database
connections, unless explicitly requested. Production migration work additionally
requires the exact-target checks and approval described below. Never print
credentials in command output, logs, chat, or Git.

## Neon and Prisma connections

`prisma/schema.prisma` defines two connection variables:

- `DATABASE_URL`: Prisma's application/runtime connection; this may use Neon's
  pooler.
- `DIRECT_DATABASE_URL`: Prisma's direct connection for migration commands.

Vercel environment variables are managed outside the repository. Before any
database operation, verify the intended environment and which URL the operation
will use without printing either URL. A missing local `.env` after switching
Codespaces is not evidence that Production configuration is missing.

Do not use the Production database as a development database unless its target
and the consequences have been explicitly checked. Do not expose credentials
in command output, logs, chat, or Git.

## P1001 and the verified Vercel Sandbox route

**Historical incident, verified 2026-10-21:** Prisma in the Codespace returned
`P1001` when connecting to Neon Production. The configured credentials and the
Vercel-Neon integration were known to be valid. Loading Production variables
locally, including through `vercel env run`, did not make the Codespace-to-Neon
connection work. The Vercel build itself only ran `next build`; it was not a
migration runner.

The successful workaround was a short-lived Vercel Sandbox used as a remote
migration runner:

1. Use the existing `patientenpfad` Vercel project and obtain fresh Production
   environment values without displaying them.
2. Transfer only the required Prisma files and environment variables securely
   to a temporary Sandbox.
3. From the Sandbox, perform read-only migration-status and schema checks
   before considering any write.
4. Review the exact migration SQL, Production history, missing migration
   sources, dependencies, and data/locking effects. Obtain explicit approval
   for the specific Production changes before executing them.
5. Execute only the approved changes, then verify schema and migration history.
   Stop the Sandbox and remove temporary secret files afterward.

In that incident the direct Neon connection also returned `P1001` from the
initial Sandbox setup. Read-only Prisma status succeeded using the existing
pooled `DATABASE_URL` via a temporary schema copy without `directUrl`. This is
a record of that specific route, not a blanket recommendation to migrate
through a pooler; select and verify the connection method for the actual
operation.

## Verified pooled pg migration for artifact delivery (2026-12-12)

This is a verified procedure for the specific migration
`20261212000000_add_questionnaire_artifact_output_variant`, not a blanket
approval to run arbitrary Prisma migrations through a pooler.

- Direct Prisma access to Neon Production returned `P1001`; a direct `pg`
  connection from the Sandbox returned `28P01`. Neither result established a
  defect in the Production application.
- A fresh Production `DATABASE_URL` from the existing Vercel project worked
  through Neon's pooler. It was obtained in an isolated linked directory with
  no local `.env` files loaded; only that URL was transferred, without
  displaying it. The temporary Sandbox egress was restricted to Neon before
  the database operation.
- Read-only preflight confirmed the Production database/user matched the URL,
  PostgreSQL 17.12, stable backend pinning for a transaction, and sufficient
  ownership/insert privileges. The only pending local migration was the
  approved migration. Its expected pre-migration schema, existing unique key,
  migration-history state, and exact SQL checksum were checked.
- The temporary Node `pg@8.16.3` runner acquired Prisma's advisory-lock key
  transaction-scoped, then executed the four statements from the unchanged
  migration file and inserted the matching `_prisma_migrations` row in the
  **same PostgreSQL transaction**. The checksum was SHA-256 of the complete,
  unchanged file:
  `3871df4671a907848f3779801022ee2d5ab5d5a9a32d4918ae20134058c7cb14`.
  The row was recorded finished with `applied_steps_count = 0`, consistent
  with the earlier externally applied October migrations. The SQL and history
  row therefore committed or would have rolled back together.
- Post-commit read-only checks confirmed both new enum values, the session
  foreign key's `ON DELETE CASCADE` and `ON UPDATE CASCADE`, the retained
  `(session_id, artifact_type)` unique key, and the finished history row with
  the exact source checksum. No medical rows were updated or deleted.
- Beforehand, the owner had confirmed a no-expiry Neon snapshot of the `main`
  branch and six-hour point-in-time recovery. Afterward, the secret file was
  removed from the Sandbox, the Sandbox was stopped, and temporary scripts,
  archives, and local secret files were removed. No Vercel environment
  variables or application connections were changed.

Do not infer that Prisma's ordinary `migrate deploy` is safe through the
pooler, or that this runner is suitable for a different migration. Reassess
the exact SQL, transaction behavior, target history, privileges, and
Prisma-history recording for each separately approved change.

## Historical migration-history exception

The 2026-10-21 and 2026-12-12 Production inspections found finished
`_prisma_migrations` entries for these migrations, but their source files were
absent from the release repository:

- `20260915000000_add_practice_documentation_content`
- `20260915010000_add_practice_documentation_templates`
- `20260915020000_add_documentation_template_selections`

Preserve these history entries. Do not recreate or baseline them, and do not
assume that repository migrations and Production history match just because a
standard status command succeeds. Recheck read-only state before future
migrations.

The 2026-12-12 inspection also found finished Production entries whose stored
checksums differ from the current local source for:

- `20260919000000_add_documentation_template_builder`
- `20260919020000_cleanup_documentation_poc`
- `20260929170000_reset_practice_definition_test_data_and_remove_versions`

These are historical discrepancies, not prerequisites for the
artifact-delivery migration. Preserve their SQL files and Production history;
do not repair or reconcile them as part of unrelated releases.

## Rollback for the artifact-delivery enum migration

The migration `20261212000000_add_questionnaire_artifact_output_variant`
preserves the existing `(session_id, artifact_type)` unique key and adds the
`XML_PATIENTENBRIEF` and `XML_FACHARZTBRIEF` enum values. The previous
application can continue using the existing `PDF`, `XML`, and `GDT` values.
The migration also changes the session foreign key to `ON DELETE CASCADE`;
keep this change so technical delivery rows cannot prevent the established
session or practice deletion process.

If the new Vercel deployment fails before the new application serves requests,
leave the additive database migration in place and keep the previous
application running. Do not reverse the migration or delete session data.

Before rolling the application back after it has served requests, check whether
variant delivery rows exist:

```sql
SELECT count(*)
FROM "QuestionnaireArtifactDelivery"
WHERE "artifact_type" IN ('XML_PATIENTENBRIEF', 'XML_FACHARZTBRIEF');
```

The previous Prisma Client cannot read rows containing these new enum values.
If the count is zero, the previous application can use the retained legacy
delivery types. If it is nonzero, do not roll back to the old application
version; deploy a compatible forward fix instead. Do not convert or delete
delivery rows, sessions, or medical data to force a rollback.

Neon point-in-time restore is not a routine code rollback: it rewinds the
branch timeline and can remove patient data created after the restore point.
Use it only for an explicitly approved recovery incident with a data-recovery
plan. The pre-migration snapshot is a recovery option, not a substitute for
the compatibility check above.

## Safe Production migration sequence

For a release that requires a database change:

1. Identify the exact target database and environment without exposing secrets.
2. Read the target's actual migration history and relevant schema. Compare them
   with the release's migration files; identify missing source files,
   partially applied work, and dependencies.
3. Review each proposed SQL operation for affected data, locks, compatibility,
   and rollback/recovery constraints. Produce the minimal ordered migration
   plan.
4. Get explicit approval for that exact Production plan before running writes.
5. Use only the verified, authorized runner and changes. Never run
   `prisma db push`, `prisma migrate deploy`, or `prisma migrate reset`
   blindly against Production. In particular, do not use `db push` or reset to
   reconcile drift.
6. Verify the resulting schema, exact migration-history/checksum state, and
   Prisma status with read-only checks. Do not push dependent application code
   until the approved database step is verified, unless the reviewed rollout
   explicitly requires a different compatible sequence.
7. Push the approved release to `main`; verify Vercel Production is `Ready` for
   the expected commit. Clean up temporary runners and secret files.

For `20261231000000_reserve_deleted_catalog_versions`, the approved SQL hash
was `22eb096c00fdfb962265d871de5215c15530b48f1737ca655d7b306412aa50ad`.
It was applied on 2026-12-31 with the existing Vercel Sandbox/Neon-pooler
procedure: acquire Prisma's transaction-scoped advisory lock, execute the
exact migration SQL and insert its history row in the same transaction, with
`lock_timeout = '3s'` and `statement_timeout = '30s'`. A read-only postflight
confirmed the finished checksum, schema objects, zero test tombstones, and
unchanged production-data fingerprints. Concurrent delete/publish behavior
was exercised only on synthetic temporary tables. Production remained on
commit `700fec51b05a5032291c11b7caa5735c18abb9e7`; no deployment was triggered.

## Organization chain references (prepared)

`20270101000000_guard_organization_chain_references` adds a reference view and
guards, without rewriting existing rows. It depends on `work_process_lock`
from the work-process archive migration. Review and verify this migration
before deploying application code that reads `organization_chain_references`.
Do not roll application code back to an older writer after starting to use
chain assignments without checking its handling of the new JSON fields.

Reference writes acquire the archive fence and read chain status without
locking a chain row. Deactivation and deletion lock the chain row first and
then the same fence. The DELETE trigger checks live and historical usage even
when called by older application code. Both paths advance the fence revision
so transactions with an older snapshot cannot silently commit conflicting
changes. Reference writes compare the JSON location, enclosing identifiers
and reference value, not just chain IDs. A second occurrence, changed step
reference, or moved occurrence requires a `READY` chain with valid pins.
Unchanged historical occurrences are retained. The position check is
conservative: removing an earlier array item can shift a later occurrence
and cause it to be revalidated.

The 2027-01-01 read-only preflight verified production commit `5b26083` and
PostgreSQL 17.12. This migration was the only pending local migration, its
target objects were absent, and the archive fence and required privileges
were present. The five guarded organizational tables had no rows at the time;
all 61 pins of `READY` chains passed validation. The empty baseline is not a
test of populated, historical snapshots. The old DELETE route does not map
the new guard error to HTTP 409. This is not a reason to bypass the guard:
apply and verify the database change before the new application, and minimize
the mixed-version window. Inspect lock effects and run the test below before
requesting approval for the migration.

### Synthetic PostgreSQL parallel test

Use [the parallel test](../scripts/organization-chain-parallel-test.cjs) only
with an approved, disposable, empty local PostgreSQL database. The test
accepts only a loopback port and the database name `organization_chain_test`.
Never point it at a tunnel, shared server, or a copy of Production. It creates
synthetic fixtures, applies the three local SQL files to them, and checks
actual lock waits, both commit orders for DELETE and deactivation under
`READ COMMITTED` and `SERIALIZABLE`, and preservation of historical references.
Use PostgreSQL 17 where available to match Production; a test on 16 does not
replace a 17 verification. The local package cache contains `pg@8.16.3`.

For an already approved disposable Docker target, use a local PostgreSQL
image, loopback-only port forwarding, no persistent volumes, and remove the
container after the test. For example, with the cached PostgreSQL 16 image:

```bash
docker run --detach --rm --pull=never --name organization-chain-test \
   --publish 127.0.0.1::5432 --tmpfs /var/lib/postgresql/data \
   -e POSTGRES_DB=organization_chain_test -e POSTGRES_PASSWORD=synthetic-only postgres:16-alpine
docker exec organization-chain-test pg_isready -h 127.0.0.1 -d organization_chain_test
```

After `pg_isready` reports that it accepts connections, run from the repository
root. The cleanup trap removes the test container and temporary driver even
on failure; if setup is abandoned before this block, stop the container.

```bash
(
   set -e
   driver_dir=$(mktemp -d)
   trap 'docker stop organization-chain-test >/dev/null; rm -rf -- "$driver_dir"' EXIT
   npm install --prefix "$driver_dir" --offline --ignore-scripts --no-save --no-audit --no-fund pg@8.16.3
   binding=$(docker port organization-chain-test 5432/tcp)
   ORGANIZATION_CHAIN_TEST_PORT="${binding##*:}" NODE_PATH="$driver_dir/node_modules" \
      node scripts/organization-chain-parallel-test.cjs
)
```

## Phase 2 planning migration sequence (prepared)

The prepared Phase 2 planning migrations are ordered by timestamp:

1. `20261213000000_add_google_calendar_planning` creates the Google credential,
   OAuth transaction, person, and legacy calendar-selection tables.
2. `20261214000000_add_provider_neutral_planning_sources` creates the generic
   source/resource tables, copies existing Google connections and selections,
   and adds a required source reference to each Google connection.
3. `20261215000000_remove_external_calendar_names` replaces previously stored
   external calendar names in both legacy and generic name fields with the
   neutral value `Google-Kalender`.

The first two SQL files are deliberately left unchanged because their target
history and checksums have not been read. The third migration preserves those
checksums and performs an explicit, transactional data cleanup. It does not
delete calendar mappings, credentials, or tables. The migration also does not
restore original names on rollback; that loss is intentional and irreversible.

Before Production approval, inspect the exact target and migration history
read-only, compare the schema and checksums for all three files, and determine
which migrations are actually pending. Include only pending Phase 2 migrations
in the exact approved plan, in timestamp order. The 2026-12-12 questionnaire
artifact migration is a separate earlier change and must be checked against the
actual target rather than assumed pending or applied. Do not run this sequence
against Production as part of release preparation.

The sequence needs a controlled deployment window. Migration 2B adds a
non-null `source_id` to `GoogleCalendarConnection`; the Phase 2A application
cannot safely remain responsible for creating new Google connections after
that migration commits. Verify application/schema compatibility first, pause
connection writes during the cutover if Phase 2A is live, apply only the
approved pending migrations, verify schema and finished history/checksums, and
then deploy the compatible Phase 2B application. Do not roll back to a Phase
2A application after 2B has been applied; use a compatible forward fix or a
previous application release that ignores these new tables. Do not reverse the
schema migrations, delete connection/mapping data, or use point-in-time restore
as a routine rollback.

The 2C privacy cleanup can be retried only if it did not commit; its transaction
updates both name fields atomically. Once committed, keep the neutral names on
application rollback. Before applying it, confirm the target has both tables
from 2A and 2B; missing or partially applied history is a stop condition for
manual investigation, not a reason to skip or edit migration files.

## TimeMonkey planning migration (prepared)

`20261228020000_add_timemonkey_planning` adds `TIMEMONKEY` to `PlanningProvider` and creates `TimeMonkeyConnection`. Its composite foreign key binds each encrypted credential to a source and its practice. The migration depends on the existing `PracticePlanningSource` table and unique key `(id, practice_id)` from the provider-neutral migration. It does not insert sources, backfill rows or modify the leading source, existing credentials, plans or baselines. Review enum and foreign-key DDL locks during the target preflight; the index is built on the new empty table. The migration does not use the new enum value in a row or default within the same SQL transaction.

The previous application can continue to use existing Google rows after the schema expansion, provided no `TIMEMONKEY` source rows have been created. Once a TimeMonkey source is configured, even if inactive, the old Prisma client is not generally compatible with reads returning the new enum value. Prefer switching back to Google within the compatible application or a compatible forward fix. Do not remove the enum or delete connection rows as a routine rollback.

Before a separate production approval, verify the exact target schema, history and pending SQL as described above. The TimeMonkey [setup guide](timemonkey-planning.md) describes the independently configured encryption key, read-only verification and explicit source switch. Keep Google leading throughout the release and the verification.

## Planning person work time frame (prepared)

`20261228030000_add_planning_person_work_time_frame` adds a nullable JSONB
column to `PracticePlanningPerson`. It adds no default, backfill, or data
updates. Existing rows remain unset, and existing templates and plan snapshots
do not need a rewrite. Person-neutral staffing requirements use the existing
template JSON. The migration does not touch external planning sources.

Review the actual target schema, history, and table lock before separate
migration approval. Apply this column before deploying code generated from the
new Prisma schema. The previous application can ignore the added column.

## GitHub authentication in Codespaces

GitHub CLI is not a prerequisite for HTTPS `git push`; the normal Codespaces
Git credential helper uses Codespaces authentication. On 2026-10-21, the
Copilot command environment did not see the same GitHub authentication as the
normal Codespace terminal. The generic `unable to get password from user`
failure alone does not prove that a token lacks repository write permission:
first distinguish an unavailable credential in the command environment from
a GitHub rejection of a supplied credential.

Do not request a new personal access token, rotate secrets, or ask the user to
install GitHub CLI on a personal computer. If Copilot cannot push but the
normal Codespace terminal is authenticated, provide one exact push command for
that terminal rather than repeating general diagnosis.

## Confirmed KIOSK release (historical)

On 2026-10-21, commit `5674709` was confirmed on GitHub `main`. Vercel's
Production deployment for that commit was checked and reported `Ready`.
This records the verified release at that time; always check the live
deployment and commit again for subsequent releases.

## Confirmed artifact-delivery release (2026-12-12)

Commit `2222fcf9459f7259603324ec95e4a38c3eba9bd8` was pushed to `main`.
The Vercel Production deployment for that commit was `Ready`, and GitHub
reported the deployment status as successful. The full test suite passed:
487 suites and 8,506 tests; the TypeScript check also passed. The repository
was clean and local `main` matched `origin/main` after publication.
