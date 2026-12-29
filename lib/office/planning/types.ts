import type { PlanningProviderId } from "./provider";

export type PlanningPerson = {
  id: string;
  name: string;
  initials: string;
  color: string;
  position: number;
  accountId: string | null;
  areaIds?: string[];
};

export type PlanningArea = { id: string; name: string };

export type PlanningShift = {
  id: string;
  sourceId: string;
  personId: string;
  startAt: string;
  endAt: string;
  timeZone: string;
  label: string | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  availabilityUnclear?: boolean;
};

export type PlanningDataStatus =
  | "demo"
  | "complete"
  | "empty"
  | "incomplete"
  | "not_configured"
  | "authorization_error"
  | "error";

export type PlanningPersonCoverage = { personId: string } & (
  { status: "complete"; assignmentKey: string; startAt: string; endAt: string } |
  { status: "unmapped" | "incomplete" | "unknown" }
);

export type PlanningCoverage = {
  sourceKey: string;
  people: PlanningPersonCoverage[];
};

export type PlanningDataResult = {
  status: PlanningDataStatus;
  provider: PlanningProviderId | null;
  coverageUnproven?: boolean;
  sourceId?: string | null;
  retrievedAt?: string;
  period?: { startDate: string; endDate: string; timeZone: string };
  coverage?: PlanningCoverage;
  people: PlanningPerson[];
  shifts: PlanningShift[];
  areas?: PlanningArea[];
  error?: string;
};

export type ShiftSegment = {
  shift: PlanningShift;
  startMinute: number;
  endMinute: number;
};

export type ShiftLane = ShiftSegment & {
  lane: number;
  laneCount: number;
};