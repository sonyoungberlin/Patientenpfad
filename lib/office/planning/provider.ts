export type NormalizedPlanningShift = {
  practiceId: string;
  sourceId: string;
  personId: string;
  startAt: string;
  endAt: string;
  timeZone: string;
  label: string | null;
  externalRef: string | null;
  occurrenceKey: string | null;
  availabilityUnclear?: boolean;
};

export type PlanningProviderId = "GOOGLE_CALENDAR" | "TIMEMONKEY";

export type PlanningResource = {
  externalResourceId: string;
  timeZone: string | null;
  personId: string | null;
};

export type PlanningProviderRequest = {
  practiceId: string;
  sourceId: string;
  startDate: string;
  endDate: string;
  resources: PlanningResource[];
};

export type PlanningSourceProvider = {
  id: PlanningProviderId;
  fetchShifts(request: PlanningProviderRequest): Promise<{
    shifts: NormalizedPlanningShift[];
    coverageUnproven?: boolean;
    coverageNotice?: string;
    resources: ({ externalResourceId: string } & (
      { status: "complete"; startAt: string; endAt: string } | { status: "incomplete" | "error" }
    ))[];
  }>;
};

export type PlanningProviderErrorKind =
  | "not_configured"
  | "authorization"
  | "incomplete"
  | "technical";

export class PlanningProviderError extends Error {
  constructor(
    readonly kind: PlanningProviderErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "PlanningProviderError";
  }
}