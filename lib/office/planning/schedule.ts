import type { PlanningShift, ShiftLane, ShiftSegment } from "./types";

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function dateOrdinal(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function getShiftSegmentsForDate(
  shifts: PlanningShift[],
  dateKey: string,
): ShiftSegment[] {
  const dayOrdinal = dateOrdinal(dateKey);
  return shifts.flatMap((shift) => {
    const start = (dateOrdinal(shift.startDate) - dayOrdinal) * 1440 + toMinutes(shift.startTime);
    const end = (dateOrdinal(shift.endDate) - dayOrdinal) * 1440 + toMinutes(shift.endTime);
    const startMinute = Math.max(0, start);
    const endMinute = Math.min(1440, end);
    return startMinute < endMinute ? [{ shift, startMinute, endMinute }] : [];
  });
}

export function layoutShiftLanes(segments: ShiftSegment[]): ShiftLane[] {
  const byPerson = new Map<string, ShiftSegment[]>();
  for (const segment of segments) {
    const group = byPerson.get(segment.shift.personId) ?? [];
    group.push(segment);
    byPerson.set(segment.shift.personId, group);
  }

  return [...byPerson.values()].flatMap((personSegments) => {
    const ordered = [...personSegments].sort(
      (a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute,
    );
    const clusters: ShiftSegment[][] = [];
    let cluster: ShiftSegment[] = [];
    let clusterEnd = -1;

    for (const segment of ordered) {
      if (cluster.length > 0 && segment.startMinute >= clusterEnd) {
        clusters.push(cluster);
        cluster = [];
        clusterEnd = -1;
      }
      cluster.push(segment);
      clusterEnd = Math.max(clusterEnd, segment.endMinute);
    }
    if (cluster.length > 0) clusters.push(cluster);

    return clusters.flatMap((overlapping) => {
      const laneEnds: number[] = [];
      const assigned = overlapping.map((segment) => {
        let lane = laneEnds.findIndex((end) => end <= segment.startMinute);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = segment.endMinute;
        return { ...segment, lane };
      });
      return assigned.map((segment) => ({
        ...segment,
        laneCount: laneEnds.length,
      }));
    });
  });
}

export function countPeopleAtMinute(
  shifts: PlanningShift[],
  dateKey: string,
  minute: number,
): number {
  return new Set(
    getShiftSegmentsForDate(shifts, dateKey)
      .filter((segment) => segment.startMinute <= minute && minute < segment.endMinute)
      .map((segment) => segment.shift.personId),
  ).size;
}

export function getDayStaffingSummary(
  shifts: PlanningShift[],
  dateKey: string,
  startMinute = 6 * 60,
  endMinute = 24 * 60,
): { minimum: number; maximum: number } {
  const counts = Array.from(
    { length: (endMinute - startMinute) / 30 },
    (_, index) => countPeopleAtMinute(shifts, dateKey, startMinute + index * 30),
  );
  return {
    minimum: Math.min(...counts),
    maximum: Math.max(...counts),
  };
}