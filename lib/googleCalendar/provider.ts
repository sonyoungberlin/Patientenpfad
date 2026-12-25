import { prisma } from "@/lib/prisma";
import {
  PlanningProviderError,
  type NormalizedPlanningShift,
  type PlanningSourceProvider,
} from "@/lib/office/planning/provider";
import {
  fetchGoogleCalendarShifts,
  GoogleCalendarApiError,
} from "./apiClient";
import {
  getGoogleCalendarAccessToken,
  GoogleCalendarServiceError,
} from "./planningData";

export const googleCalendarPlanningProvider: PlanningSourceProvider = {
  id: "GOOGLE_CALENDAR",
  async fetchShifts(request) {
    let accessToken: string;
    try {
      accessToken = await getGoogleCalendarAccessToken(request.practiceId, request.sourceId);
    } catch (error) {
      if (error instanceof GoogleCalendarServiceError) {
        throw new PlanningProviderError(
          error.notConfigured ? "not_configured" : error.reauthorizationRequired ? "authorization" : "technical",
          error.message,
        );
      }
      throw new PlanningProviderError("technical", "Google Kalender ist vorübergehend nicht erreichbar.");
    }

    try {
      const shifts: NormalizedPlanningShift[] = [];
      for (const resource of request.resources) {
        if (!resource.personId) continue;
        shifts.push(...await fetchGoogleCalendarShifts({
          accessToken,
          practiceId: request.practiceId,
          sourceId: request.sourceId,
          calendarId: resource.externalResourceId,
          personId: resource.personId,
          timeZone: resource.timeZone,
          startDate: request.startDate,
          endDate: request.endDate,
        }));
      }
      return shifts;
    } catch (error) {
      if (error instanceof GoogleCalendarApiError && error.reauthorizationRequired) {
        await Promise.all([
          prisma.googleCalendarConnection.updateMany({
            where: { practice_id: request.practiceId, source_id: request.sourceId },
            data: {
              status: "REAUTH_REQUIRED",
              last_error: "Die Google-Autorisierung muss erneuert werden.",
            },
          }),
          prisma.practicePlanningSource.updateMany({
            where: { id: request.sourceId, practice_id: request.practiceId },
            data: {
              connection_status: "REAUTH_REQUIRED",
              last_error: "Die Google-Autorisierung muss erneuert werden.",
            },
          }),
        ]).catch(() => undefined);
        throw new PlanningProviderError("authorization", "Die Google-Autorisierung muss erneuert werden.");
      }
      if (error instanceof GoogleCalendarApiError && error.incomplete) {
        throw new PlanningProviderError("incomplete", error.message);
      }
      throw new PlanningProviderError(
        "technical",
        error instanceof GoogleCalendarApiError ? error.message : "Google Kalender konnte nicht geladen werden.",
      );
    }
  },
};