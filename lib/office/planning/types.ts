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
  personId: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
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