export type PlanningPerson = {
  id: string;
  name: string;
  initials: string;
  color: string;
  position: number;
  accountId: string | null;
};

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
};

export type PlanningDataStatus =
  | "demo"
  | "complete"
  | "empty"
  | "incomplete"
  | "not_configured"
  | "authorization_error"
  | "error";

export type PlanningDataResult = {
  status: PlanningDataStatus;
  provider: "GOOGLE_CALENDAR" | null;
  sourceId?: string | null;
  people: PlanningPerson[];
  shifts: PlanningShift[];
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