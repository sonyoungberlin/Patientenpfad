import { googleCalendarPlanningProvider } from "@/lib/googleCalendar/provider";
import { timeMonkeyPlanningProvider } from "@/lib/timeMonkey/provider";
import type { PlanningProviderId, PlanningSourceProvider } from "./provider";

const providers: Record<PlanningProviderId, PlanningSourceProvider> = {
  GOOGLE_CALENDAR: googleCalendarPlanningProvider,
  TIMEMONKEY: timeMonkeyPlanningProvider,
};

export function getPlanningProvider(id: string): PlanningSourceProvider | null {
  return Object.prototype.hasOwnProperty.call(providers, id)
    ? providers[id as PlanningProviderId]
    : null;
}