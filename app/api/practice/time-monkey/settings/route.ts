import { randomUUID } from "crypto";
import { PlanningProvider, PracticeRole, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { addDays, PLANNING_TIME_ZONE } from "@/lib/office/planning/dates";
import { validDateKey } from "@/lib/office/planning/organizationPlanSnapshot";
import { PlanningProviderError } from "@/lib/office/planning/provider";
import { createTimeMonkeyClient } from "@/lib/timeMonkey/apiClient";
import { decryptTimeMonkeyKey, encryptTimeMonkeyKey } from "@/lib/timeMonkey/secrets";
import { fetchTimeMonkeySchedule } from "@/lib/timeMonkey/shifts";

const roles = [PracticeRole.OWNER];
const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };
const success = (data = {}) => NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
const failure = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

function sourceKey(practiceId: string, provider: PlanningProvider = PlanningProvider.TIMEMONKEY) {
  return { practice_id_provider: { practice_id: practiceId, provider } };
}

function loadSource(practiceId: string) {
  return prisma.practicePlanningSource.findUnique({
    where: sourceKey(practiceId),
    select: { id: true, is_active: true, timemonkey_connection: true, resources: {
      select: { external_resource_id: true, person_id: true },
    } },
  });
}

export async function GET(req: NextRequest) {
  const auth = await requirePracticeRole(req, roles);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) return failure(403, "Kein Praxiszugriff.");
  try {
    const [source, google, people] = await Promise.all([
      loadSource(practice.id),
      prisma.practicePlanningSource.findUnique({ where: sourceKey(practice.id, PlanningProvider.GOOGLE_CALENDAR), select: { connection_status: true } }),
      prisma.practicePlanningPerson.findMany({ where: { practice_id: practice.id }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, archived_at: true } }),
    ]);
    const mappedPersonIds = new Set(source?.resources.flatMap(({ person_id }) => person_id ? [person_id] : []) ?? []);
    return success({ configured: Boolean(source?.timemonkey_connection), leading: source?.is_active ?? false,
      verified: Boolean(source?.timemonkey_connection?.verified_at), googleReady: google?.connection_status === "CONNECTED",
      mappings: source?.resources ?? [], people: people.filter((person) => !person.archived_at || mappedPersonIds.has(person.id)) });
  } catch {
    return failure(503, "TimeMonkey-Einstellungen konnten nicht geladen werden.");
  }
}

function switchSource(practiceId: string, provider: PlanningProvider) {
  return prisma.$transaction(async (tx) => {
    const target = await tx.practicePlanningSource.findUnique({ where: sourceKey(practiceId, provider), select: {
      id: true, connection_status: true, timemonkey_connection: { select: { verified_at: true } },
      resources: { where: { person_id: { not: null } }, take: 1, select: { person_id: true } },
    } });
    if (target?.connection_status !== "CONNECTED" || (provider === "TIMEMONKEY" && (!target.timemonkey_connection?.verified_at || !target.resources.length))) return false;
    await tx.practicePlanningSource.updateMany({
      where: { practice_id: practiceId, leading_practice_id: practiceId, id: { not: target.id } },
      data: { is_active: false, leading_practice_id: null },
    });
    await tx.practicePlanningSource.update({ where: { id_practice_id: { id: target.id, practice_id: practiceId } },
      data: { is_active: true, leading_practice_id: practiceId } });
    return true;
  }, serializable);
}

export async function POST(req: NextRequest) {
  const auth = await requirePracticeRole(req, roles);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) return failure(403, "Kein Praxiszugriff.");
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return failure(415, "JSON erforderlich.");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return failure(400, "Ungültige Eingabe.");
  const practiceId = practice.id;

  try {
    if (body.action === "activate" || body.action === "restoreGoogle") {
      const provider = body.action === "activate" ? PlanningProvider.TIMEMONKEY : PlanningProvider.GOOGLE_CALENDAR;
      return await switchSource(practiceId, provider) ? success() : failure(409, "Die Dienstplanquelle ist noch nicht zur Umschaltung bereit.");
    }
    if (body.action === "configure") {
      const apiKey = typeof body.apiKey === "string" && body.apiKey.length <= 2048 ? body.apiKey.trim() : "";
      if (!/^[\x21-\x7e]{1,2048}$/.test(apiKey)) return failure(400, "Ungültiger TimeMonkey-API-Key.");
      const previous = await loadSource(practiceId);
      if (previous?.is_active) return failure(409, "TimeMonkey ist führend. Vor dem Schlüsselwechsel zuerst die Quelle wechseln.");
      const company = await createTimeMonkeyClient(apiKey).company();
      const configured = await prisma.$transaction(async (tx) => {
        const source = await tx.practicePlanningSource.upsert({ where: sourceKey(practiceId),
          create: { practice_id: practiceId, provider: PlanningProvider.TIMEMONKEY }, update: {},
          select: { id: true, is_active: true, timemonkey_connection: { select: { company_id: true } } },
        });
        if (source.is_active || (source.timemonkey_connection && source.timemonkey_connection.company_id !== company.id)) return false;
        const encrypted = encryptTimeMonkeyKey(apiKey, practiceId, source.id);
        await tx.timeMonkeyConnection.upsert({ where: { source_id: source.id },
          create: { source_id: source.id, practice_id: practiceId, company_id: company.id, api_key_encrypted: encrypted },
          update: { api_key_encrypted: encrypted, revision: randomUUID(), verified_at: null },
        });
        await tx.practicePlanningSource.update({ where: { id: source.id }, data: { connection_status: "CONNECTED", connected_at: new Date(), last_error: null } });
        return true;
      }, serializable);
      return configured ? success({ company: company.name }) : failure(409, "Der Schlüssel passt nicht zum gespeicherten Standort oder TimeMonkey ist bereits führend.");
    }

    if (!["employees", "mappings", "verify"].includes(body.action)) return failure(400, "Unbekannte Aktion.");
    const source = await loadSource(practiceId);
    const connection = source?.timemonkey_connection;
    if (!source || !connection) return failure(409, "Zuerst einen TimeMonkey-Zugang hinterlegen.");
    const client = createTimeMonkeyClient(decryptTimeMonkeyKey(connection.api_key_encrypted, practiceId, source.id));
    const revision = { source_id: source.id, practice_id: practiceId, revision: connection.revision };

    if (body.action === "employees") return success({ employees: await client.employees() });
    if (body.action === "mappings") {
      if (!Array.isArray(body.mappings) || body.mappings.length > 2000) return failure(400, "Ungültige Zuordnungen.");
      const mappings = new Map<string, string>();
      for (const entry of body.mappings) {
        if (!entry || typeof entry.employeeId !== "string" || typeof entry.personId !== "string" || !entry.employeeId || !entry.personId || mappings.has(entry.employeeId)) {
          return failure(400, "Ungültige oder mehrfache Mitarbeiterzuordnung.");
        }
        mappings.set(entry.employeeId, entry.personId);
      }
      const employees = new Set((await client.employees()).map(({ id }) => id));
      if ([...mappings.keys()].some((id) => !employees.has(id))) return failure(422, "Eine externe Person gehört nicht zum Standort.");
      const ids = [...new Set(mappings.values())];
      const saved = await prisma.$transaction(async (tx) => {
        const [existingMappings, people] = await Promise.all([
          tx.practicePlanningResourceMapping.findMany({ where: { practice_id: practiceId, source_id: source.id }, select: { external_resource_id: true, person_id: true } }),
          tx.practicePlanningPerson.findMany({ where: { practice_id: practiceId, id: { in: ids } }, select: { id: true, archived_at: true } }),
        ]);
        if (people.length !== ids.length) return "invalid";
        const previousByEmployee = new Map(existingMappings.map(({ external_resource_id, person_id }) => [external_resource_id, person_id]));
        if ([...mappings].some(([employeeId, personId]) => people.find((person) => person.id === personId)?.archived_at &&
          previousByEmployee.get(employeeId) !== personId)) return "archived";
        const updated = await tx.timeMonkeyConnection.updateMany({ where: revision, data: { revision: randomUUID(), verified_at: null } });
        if (!updated.count) return "stale";
        await tx.practicePlanningResourceMapping.deleteMany({ where: { practice_id: practiceId, source_id: source.id } });
        if (mappings.size) await tx.practicePlanningResourceMapping.createMany({ data: [...mappings].map(([employeeId, personId]) => ({
          practice_id: practiceId, source_id: source.id, external_resource_id: employeeId, person_id: personId,
          display_name: "TimeMonkey", time_zone: PLANNING_TIME_ZONE,
        })) });
        return "saved";
      }, serializable);
      return saved === "saved" ? success() : saved === "invalid" ? failure(422, "Eine Planperson gehört nicht zu dieser Praxis.")
        : saved === "archived" ? failure(422, "Archivierte Planpersonen können nicht neu zugeordnet werden.")
          : failure(409, "Die Konfiguration wurde geändert. Bitte neu laden.");
    }

    if (typeof body.date !== "string" || !validDateKey(body.date) || (body.days !== 1 && body.days !== 7)) return failure(400, "Ungültiger Prüfzeitraum.");
    const resources = source.resources.flatMap(({ external_resource_id, person_id }) => person_id
      ? [{ externalResourceId: external_resource_id, personId: person_id, timeZone: PLANNING_TIME_ZONE }] : []);
    if (!resources.length) return failure(409, "Zuerst TimeMonkey-Mitarbeitende zuordnen.");
    const pendingRevision = randomUUID();
    await prisma.timeMonkeyConnection.update({ where: revision, data: { revision: pendingRevision, verified_at: null } });
    const company = await client.company();
    if (company.id !== connection.company_id) return failure(409, "Der Standort stimmt nicht mit der gespeicherten Verbindung überein.");
    const employees = new Set((await client.employees()).map(({ id }) => id));
    if (resources.some(({ externalResourceId }) => !employees.has(externalResourceId))) return failure(409, "Mindestens eine Zuordnung ist nicht mehr im Standort vorhanden.");
    const result = await fetchTimeMonkeySchedule(client, { practiceId, sourceId: source.id, resources, startDate: body.date, endDate: addDays(body.date, body.days - 1) });
    const shifts = result.shifts.map(({ personId, startAt, endAt, availabilityUnclear }) => ({ personId, startAt, endAt, availabilityUnclear }));
    const verified = shifts.some(({ availabilityUnclear }) => !availabilityUnclear);
    const updated = await prisma.timeMonkeyConnection.updateMany({ where: { ...revision, revision: pendingRevision }, data: { verified_at: verified ? new Date() : null } });
    return updated.count ? success({ verified, shifts, company: company.name, warning: result.coverageNotice }) : failure(409, "Die Konfiguration wurde während der Prüfung geändert.");
  } catch (error) {
    if (error instanceof PlanningProviderError) return failure(error.kind === "authorization" ? 422 : 503, error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code)) return failure(409, "Die Konfiguration wurde gleichzeitig geändert. Bitte erneut versuchen.");
    return failure(503, "Die TimeMonkey-Aktion konnte nicht abgeschlossen werden.");
  }
}