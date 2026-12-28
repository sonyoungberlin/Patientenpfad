import { prisma } from "@/lib/prisma";
import { PlanningProviderError, type PlanningSourceProvider } from "@/lib/office/planning/provider";
import { createTimeMonkeyClient } from "./apiClient";
import { decryptTimeMonkeyKey } from "./secrets";
import { fetchTimeMonkeySchedule } from "./shifts";

export const timeMonkeyPlanningProvider: PlanningSourceProvider = {
  id: "TIMEMONKEY",
  async fetchShifts(request) {
    const { practiceId, sourceId } = request;
    const connection = await prisma.timeMonkeyConnection.findUnique({
      where: { source_id_practice_id: { source_id: sourceId, practice_id: practiceId } },
      select: { api_key_encrypted: true },
    });
    if (!connection) throw new PlanningProviderError("not_configured", "Der TimeMonkey-Zugang ist nicht konfiguriert.");
    return fetchTimeMonkeySchedule(createTimeMonkeyClient(decryptTimeMonkeyKey(connection.api_key_encrypted, practiceId, sourceId)), request);
  },
};