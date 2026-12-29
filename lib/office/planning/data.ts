import { createHash } from "crypto";
import { PlanningSourceConnectionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSyntheticShiftsForRange, SAMPLE_PEOPLE } from "./sampleData";
import { dateTimeInTimeZone, PLANNING_TIME_ZONE } from "./dates";
import { getPlanningProvider } from "./providers";
import { PlanningProviderError, type NormalizedPlanningShift } from "./provider";
import type { PlanningDataResult, PlanningPerson, PlanningPersonCoverage, PlanningShift } from "./types";

export async function getPlanningDataForRange(
  practiceId: string,
  startDate: string,
  endDate: string,
  { includeAreas = false } = {},
): Promise<PlanningDataResult> {
  let selectedProvider: PlanningDataResult["provider"] = null;
  let selectedSourceId: string | null = null;
  let people: PlanningPerson[] = [];
  try {
    const source = await prisma.practicePlanningSource.findFirst({
      where: {
        practice_id: practiceId,
        leading_practice_id: practiceId,
        is_active: true,
      },
    });
    if (!source) {
      return {
        status: "demo",
        provider: null,
        sourceId: null,
        people: SAMPLE_PEOPLE,
        shifts: getSyntheticShiftsForRange(startDate, endDate),
      };
    }
    selectedProvider = source.provider;
    selectedSourceId = source.id;

    const peopleRows = await prisma.practicePlanningPerson.findMany({
      where: { practice_id: practiceId },
      orderBy: [{ position: "asc" }, { name: "asc" }],
      select: { id: true, name: true, initials: true, color: true, position: true,
        area_memberships: includeAreas ? { select: { area_id: true } } : false },
    });
    people = peopleRows.map(({ area_memberships, ...person }) => ({
      ...person,
      accountId: null,
      ...(includeAreas ? { areaIds: area_memberships.map(({ area_id }) => area_id) } : {}),
    }));
    if (source.connection_status === PlanningSourceConnectionStatus.REAUTH_REQUIRED) {
      return unavailable("authorization_error", source.provider, people, "Die Autorisierung der Schichtplanquelle muss erneuert werden.", source.id);
    }
    if (source.connection_status !== PlanningSourceConnectionStatus.CONNECTED) {
      return unavailable("not_configured", source.provider, people, "Die Schichtplanquelle ist nicht verbunden.", source.id);
    }

    const provider = getPlanningProvider(source.provider);
    if (!provider) {
      return unavailable("not_configured", source.provider, people, "Diese Schichtplanquelle ist in dieser Anwendung nicht verfügbar.", source.id);
    }
    const resources = await prisma.practicePlanningResourceMapping.findMany({
      where: { practice_id: practiceId, source_id: source.id },
      select: { external_resource_id: true, time_zone: true, person_id: true },
    });
    const personIds = new Set(people.map(({ id }) => id));
    const { shifts, resources: fetched, coverageUnproven, coverageNotice } = await provider.fetchShifts({
      practiceId,
      sourceId: source.id,
      startDate,
      endDate,
      resources: resources.map((resource) => ({
        externalResourceId: resource.external_resource_id,
        timeZone: resource.time_zone,
        personId: resource.person_id && personIds.has(resource.person_id) ? resource.person_id : null,
      })),
    });
    const incomplete = coverageUnproven || fetched.some(({ status }) => status !== "complete");
    const failed = fetched.length > 0 && fetched.every(({ status }) => status === "error");
    const fetchedById = new Map(fetched.map((entry) => [entry.externalResourceId, entry]));
    const ambiguous = resources.some(({ person_id }) => !person_id || !personIds.has(person_id));
    const coverage: PlanningPersonCoverage[] = people.map(({ id: personId }) => {
      const assigned = resources.filter(({ person_id }) => person_id === personId);
      if (!assigned.length) return { personId, status: "unmapped" };
      const results = assigned.map(({ external_resource_id }) => fetchedById.get(external_resource_id));
      if (results.some((entry) => entry && entry.status !== "complete")) return { personId, status: "incomplete" };
      if (ambiguous || !results.every((entry) => entry?.status === "complete")) return { personId, status: "unknown" };
      const startAt = results.map((entry) => entry.startAt).sort().at(-1)!;
      const endAt = results.map((entry) => entry.endAt).sort()[0];
      if (startAt >= endAt) return { personId, status: "unknown" };
      const assignmentKey = fingerprint([practiceId, source.id, personId, assigned.map(({ external_resource_id, time_zone }) => JSON.stringify([external_resource_id, time_zone])).sort()]);
      return { personId, status: "complete", assignmentKey, startAt, endAt };
    });
    if (!incomplete) await prisma.practicePlanningSource.updateMany({
      where: { id: source.id, practice_id: practiceId },
      data: { last_error: null },
    });
    const areas = includeAreas ? await prisma.practicePlanningArea.findMany({
      where: { practice_id: practiceId },
      orderBy: [{ sort_order: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }) : undefined;
    return {
      status: failed ? "error" : incomplete ? "incomplete" : shifts.length === 0 ? "empty" : "complete",
      ...(incomplete ? { error: failed ? "Schichtplandaten konnten nicht geladen werden." : "Der Schichtplanabruf ist unvollständig." } : {}),
      ...(coverageUnproven ? { coverageUnproven: true, error: coverageNotice ?? "Nur veröffentlichte Schichten sind sichtbar. Für übrige Zeiten ist die Planung unklar." } : {}),
      provider: source.provider,
      sourceId: source.id,
      retrievedAt: new Date().toISOString(),
      period: { startDate, endDate, timeZone: PLANNING_TIME_ZONE },
      coverage: { sourceKey: fingerprint([practiceId, source.id, source.provider, source.connected_at?.toISOString() ?? null]), people: coverage },
      people,
      ...(areas ? { areas } : {}),
      shifts: shifts.map(toPlanningViewShift),
    };
  } catch (error) {
    if (error instanceof PlanningProviderError) {
      const status = error.kind === "authorization"
        ? "authorization_error"
        : error.kind === "not_configured"
          ? "not_configured"
          : error.kind === "incomplete"
            ? "incomplete"
            : "error";
      return unavailable(status, selectedProvider, people, error.message, selectedSourceId);
    }
    return unavailable("error", selectedProvider, people, "Schichtplandaten konnten nicht geladen werden.", selectedSourceId);
  }
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function toPlanningViewShift(shift: NormalizedPlanningShift): PlanningShift {
  const start = dateTimeInTimeZone(shift.startAt, shift.timeZone);
  const end = dateTimeInTimeZone(shift.endAt, shift.timeZone);
  const identity = shift.externalRef
    ? [shift.sourceId, shift.externalRef, shift.occurrenceKey ?? ""].join(":")
    : [shift.sourceId, shift.practiceId, shift.personId, shift.startAt, shift.endAt].join(":");
  return {
    id: createHash("sha256").update(identity).digest("hex"),
    sourceId: shift.sourceId,
    personId: shift.personId,
    startAt: shift.startAt,
    endAt: shift.endAt,
    timeZone: shift.timeZone,
    label: null,
    ...(shift.availabilityUnclear ? { availabilityUnclear: true } : {}),
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
  };
}

function unavailable(
  status: PlanningDataResult["status"],
  provider: PlanningDataResult["provider"],
  people: PlanningPerson[],
  error: string,
  sourceId: string | null = null,
): PlanningDataResult {
  return { status, provider, sourceId, people, shifts: [], error };
}