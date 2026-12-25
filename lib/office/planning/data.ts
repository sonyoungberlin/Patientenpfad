import { createHash } from "crypto";
import { PlanningSourceConnectionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSyntheticShiftsForRange, SAMPLE_PEOPLE } from "./sampleData";
import { dateTimeInTimeZone } from "./dates";
import { getPlanningProvider } from "./providers";
import { PlanningProviderError, type NormalizedPlanningShift } from "./provider";
import type { PlanningDataResult, PlanningPerson, PlanningShift } from "./types";

export async function getPlanningDataForRange(
  practiceId: string,
  startDate: string,
  endDate: string,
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
      select: { id: true, name: true, initials: true, color: true, position: true },
    });
    people = peopleRows.map((person) => ({ ...person, accountId: null }));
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
    const shifts = await provider.fetchShifts({
      practiceId,
      sourceId: source.id,
      startDate,
      endDate,
      resources: resources.map((resource) => ({
        externalResourceId: resource.external_resource_id,
        timeZone: resource.time_zone,
        personId: resource.person_id,
      })),
    });
    await prisma.practicePlanningSource.updateMany({
      where: { id: source.id, practice_id: practiceId },
      data: { last_error: null },
    });
    return {
      status: shifts.length === 0 ? "empty" : "complete",
      provider: source.provider,
      sourceId: source.id,
      people,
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