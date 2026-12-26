import { prisma } from "@/lib/prisma";
import {
  PlanningProviderError,
  type NormalizedPlanningShift,
  type PlanningSourceProvider,
} from "@/lib/office/planning/provider";
import {
  fetchGoogleCalendarShifts,
  googleCalendarQueryWindow,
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
      const resources: Awaited<ReturnType<PlanningSourceProvider["fetchShifts"]>>["resources"] = [];
      for (const resource of request.resources) {
        if (!resource.personId) continue;
        try {
          const query = {
            accessToken, practiceId: request.practiceId, sourceId: request.sourceId,
            calendarId: resource.externalResourceId, personId: resource.personId, timeZone: resource.timeZone,
            startDate: request.startDate, endDate: request.endDate,
          };
          shifts.push(...await fetchGoogleCalendarShifts(query));
          resources.push({ externalResourceId: resource.externalResourceId, status: "complete", ...googleCalendarQueryWindow(query) });
        } catch (error) {
          if (error instanceof GoogleCalendarApiError && error.reauthorizationRequired) throw error;
          resources.push({ externalResourceId: resource.externalResourceId,
            status: error instanceof GoogleCalendarApiError && error.incomplete ? "incomplete" : "error" });
        }
      }
      return { shifts, resources };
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
      throw new PlanningProviderError(
        "technical",
        error instanceof GoogleCalendarApiError ? error.message : "Google Kalender konnte nicht geladen werden.",
      );
    }
  },
};