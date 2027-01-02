"use client";

import { useMemo, useState } from "react";
import { addDays, dateTimeInTimeZone, formatPlanningDate, getWeekDateKeys, localDateTimeToInstant } from "@/lib/office/planning/dates";
import { compareRegularStaffingWeek, isUsableTimeMonkeyWeek, staffingFunctionOptions, staffingFunctionSuitabilityDetails, validateRegularStaffingAssignments, type RegularStaffingAssignmentInput } from "@/lib/office/planning/regularStaffing";
import { snapshotPlanningTasks } from "@/lib/office/planning/impactAnalysis";
import { contentKey } from "@/lib/practiceOrganization/validation";
import type { OrganizationPlanRegularStaffing, OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
import type { PlanningDataResult, PlanningPerson, PlanningShift } from "@/lib/office/planning/types";

type StaffingPlan = {
  id: string;
  version: number;
  title: string;
  start_date: string;
  end_date: string;
  time_zone: string;
  note: string | null;
  source_template_id: string | null;
  source_template_title: string | null;
  snapshot: OrganizationPlanSnapshot;
  updated_at: string;
};

type WishPlan = {
  id: string;
  version: number;
  title: string;
  startDate: string;
  snapshot: OrganizationPlanSnapshot;
};

type StaffingPerson = Pick<PlanningPerson, "id" | "name" | "initials" | "color">;

type SegmentDraft = RegularStaffingAssignmentInput;

type Props = {
  sourceWish?: WishPlan;
  savedPlan?: Pick<StaffingPlan, "id" | "version" | "title" | "start_date" | "end_date" | "snapshot">;
  people: StaffingPerson[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (plan: StaffingPlan) => void;
};

function formatLocalInput(value: string, timeZone: string): string {
  const local = dateTimeInTimeZone(value, timeZone);
  return `${local.date}T${local.time}`;
}

function parseLocalInput(value: string, timeZone: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  try {
    return localDateTimeToInstant(value.slice(0, 10), value.slice(11), timeZone);
  } catch {
    return null;
  }
}

function segmentFromShift(shift: Pick<PlanningShift, "id" | "personId" | "startAt" | "endAt">): SegmentDraft {
  return { id: `${shift.id}-segment`, sourceShiftId: shift.id, functionId: "", personId: shift.personId, startAt: shift.startAt, endAt: shift.endAt };
}

function timeLabel(value: string, timeZone: string): string {
  const local = dateTimeInTimeZone(value, timeZone);
  return `${formatPlanningDate(local.date, { weekday: "short" })} ${local.time}`;
}

function weeklyMinuteLabel(minute: number): string {
  if (minute === 10_080) return "Mo 00:00";
  const day = Math.floor(minute / 1440);
  const clock = minute % 1440;
  return `${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][day]} ${String(Math.floor(clock / 60)).padStart(2, "0")}:${String(clock % 60).padStart(2, "0")}`;
}

export default function OrganizationPlanStaffingPanel({ sourceWish, savedPlan, people, canEdit, onClose, onSaved }: Props) {
  const saved = savedPlan?.snapshot.regularStaffing ?? null;
  const editingExisting = Boolean(savedPlan && saved);
  const [editing, setEditing] = useState(!editingExisting);
  const [weekStart, setWeekStart] = useState(() => getWeekDateKeys(sourceWish?.startDate ?? saved?.source.period.startDate ?? new Date().toISOString().slice(0, 10))[0]);
  const [schedule, setSchedule] = useState<PlanningDataResult | null>(null);
  const [comparisonWeekStart, setComparisonWeekStart] = useState(() => getWeekDateKeys(addDays(saved?.source.period.startDate ?? weekStart, 7))[0]);
  const [copyWeekStart, setCopyWeekStart] = useState(() => getWeekDateKeys(addDays(savedPlan?.start_date ?? weekStart, 7))[0]);
  const [comparisonSchedule, setComparisonSchedule] = useState<PlanningDataResult | null>(null);
  const [segments, setSegments] = useState<SegmentDraft[]>(() => saved?.assignments.map(({ startAt, endAt, ...assignment }) => ({ ...assignment, startAt, endAt })) ?? []);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const planSnapshot = sourceWish?.snapshot ?? savedPlan?.snapshot;
  const functionOptions = useMemo(() => planSnapshot ? staffingFunctionOptions(planSnapshot) : [], [planSnapshot]);
  const referenceShifts = saved?.shifts ?? [];
  const importedShifts = schedule?.shifts ?? [];
  const shifts = saved ? referenceShifts : importedShifts.map(({ id, personId, startAt, endAt, timeZone, availabilityUnclear }) => ({
    id, personId, startAt, endAt, timeZone, ...(availabilityUnclear ? { availabilityUnclear: true as const } : {}),
  }));
  const roster = saved ? saved.people : schedule?.people ?? people;
  const segmentsByShift = new Map<string, SegmentDraft[]>();
  for (const segment of segments) {
    const entries = segmentsByShift.get(segment.sourceShiftId) ?? [];
    entries.push(segment);
    segmentsByShift.set(segment.sourceShiftId, entries);
  }
  const hasUsableSchedule = isUsableTimeMonkeyWeek(schedule);
  const comparison = saved ? compareRegularStaffingWeek(saved, comparisonSchedule) : null;
  const assignedSegments = segments.filter(({ functionId }) => functionId);
  const period = saved?.source.period ?? schedule?.period;
  let assignmentError = "";
  const validAssignments = period && validateRegularStaffingAssignments({ period, shifts, assignments: assignedSegments,
    functionIds: new Set(functionOptions.map(({ fn }) => fn.id)), plan: planSnapshot,
    onInvalid: (message) => { assignmentError = message; } });

  function functionSelect(segment: SegmentDraft, shift: typeof shifts[number], emptyLabel: string) {
    const options = functionOptions.map((option) => {
      const { status: suitability, excluded, tasks } = staffingFunctionSuitabilityDetails(planSnapshot!, option, segment, shift.timeZone);
      const excludedKeys = new Set(excluded.map(contentKey));
      const restrictions = [...new Set(snapshotPlanningTasks(option.fn, option.group)
        .filter(({ content }) => excludedKeys.has(contentKey(content))).map(({ content }) => content.title))];
      const conflict = assignedSegments.some((other) => other.id !== segment.id && other.personId === segment.personId &&
        (other.sourceShiftId === segment.sourceShiftId || other.functionId !== option.fn.id) &&
        other.startAt < segment.endAt && other.endAt > segment.startAt);
      const reason = suitability === "excluded" ? "Fachlich ausgeschlossen" : suitability === "pending" ? "Eignung zu prüfen"
        : suitability === "unknown" ? tasks.length ? "Eignung unbekannt" : "Eignung unbekannt: keine aufgelöste Aufgabe im Abschnitt" : shift.availabilityUnclear ? "Verfügbarkeit unbekannt"
        : conflict ? "Zeitgleich anderweitig besetzt" : segment.startAt < shift.startAt || segment.endAt > shift.endAt || segment.startAt >= segment.endAt
          ? "Außerhalb des Schichtintervalls" : null;
      return { id: option.fn.id, label: option.label, reason, restrictions };
    });
    const selected = options.find(({ id }) => id === segment.functionId);
    const uncertain = options.filter(({ reason }) => reason?.startsWith("Eignung") || reason === "Verfügbarkeit unbekannt");
    return <>
      <label>Funktion<select value={segment.functionId} onChange={(event) => updateSegment(segment.id, { functionId: event.target.value })}>
        <option value="">{emptyLabel}</option>
        {segment.functionId && !selected && <option value={segment.functionId} disabled>Bisherige Funktion · Nicht auflösbar</option>}
        {options.filter(({ id, reason }) => !reason || id === segment.functionId).map(({ id, label, reason, restrictions }) => <option value={id} key={id} disabled={!!reason}>
          {label}{reason ? ` · ${reason}` : restrictions.length ? ` · nicht für ${restrictions.join(", ")}` : ""}
        </option>)}
      </select></label>
      {selected?.reason && <p className="organization-plan-warning">{selected.reason}</p>}
      {!!selected?.restrictions.length && <p>Persönlich ausgeschlossen: {selected.restrictions.join(", ")}</p>}
      {uncertain.length > 0 && <details><summary>Eignung oder Verfügbarkeit nicht bestätigt ({uncertain.length})</summary><ul>
        {uncertain.map(({ id, label, reason }) => <li key={id}>{label}: {reason}</li>)}
      </ul></details>}
    </>;
  }

  async function fetchWeek(startDate: string, compare = false) {
    const dates = getWeekDateKeys(startDate);
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/office/planning?start=${dates[0]}&end=${dates[6]}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.data) throw new Error(result.error ?? "Die Dienstplanwoche konnte nicht geladen werden.");
      const next = result.data as PlanningDataResult;
      if (compare) {
        setComparisonSchedule(next);
        if (!compareRegularStaffingWeek(saved!, next)) setError("Der aktuelle Abruf lässt sich nicht mit der gespeicherten TimeMonkey-Referenz vergleichen.");
      } else {
        if (!isUsableTimeMonkeyWeek(next)) {
          setSchedule(next);
          setSegments([]);
          setConfirmed(false);
          setError(next.error ?? "Für diese Woche liegt keine nutzbare TimeMonkey-Referenz vor.");
          return;
        }
        const oldByShift = new Map<string, SegmentDraft[]>();
        for (const segment of segments) {
          const entries = oldByShift.get(segment.sourceShiftId) ?? [];
          entries.push(segment);
          oldByShift.set(segment.sourceShiftId, entries);
        }
        setSchedule(next);
        setSegments(next.shifts.flatMap((shift) => oldByShift.get(shift.id) ?? [segmentFromShift(shift)]));
        setConfirmed(false);
        setStale(false);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Die Dienstplanwoche konnte nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }

  function updateSegment(id: string, patch: Partial<SegmentDraft>) {
    setSegments((current) => current.map((segment) => segment.id === id ? { ...segment, ...patch } : segment));
    setMessage("");
  }

  function splitSegment(segment: SegmentDraft) {
    const start = Date.parse(segment.startAt);
    const end = Date.parse(segment.endAt);
    const middle = start + Math.floor((end - start) / 120_000) * 60_000;
    if (middle <= start || middle >= end) return;
    const right: SegmentDraft = { ...segment, id: crypto.randomUUID(), functionId: "", startAt: new Date(middle).toISOString() };
    setSegments((current) => current.flatMap((entry) => entry.id === segment.id
      ? [{ ...entry, endAt: right.startAt }, right] : [entry]));
    setMessage("");
  }

  function resetShift(shift: typeof shifts[number]) {
    setSegments((current) => [...current.filter((segment) => segment.sourceShiftId !== shift.id), {
      id: `${shift.id}-segment`, sourceShiftId: shift.id, functionId: "", personId: shift.personId, startAt: shift.startAt, endAt: shift.endAt,
    }]);
    setMessage("");
  }

  async function save() {
    if (saving || !editing || !validAssignments) return;
    if (!saved && (!sourceWish || !schedule || !confirmed || stale || !hasUsableSchedule)) return;
    setSaving(true);
    setError("");
    setMessage("");
    const assignments = assignedSegments;
    try {
      const response = saved && savedPlan
        ? await fetch(`/api/office/organization-plans/${encodeURIComponent(savedPlan.id)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version: savedPlan.version, regularStaffingAssignments: assignments }),
        })
        : await fetch("/api/office/organization-plans", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ regularStaffingFromId: sourceWish!.id, weekStart: schedule!.period!.startDate,
            confirmed: true, expectedSchedule: schedule, assignments }),
        });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        if (result.code === "SCHEDULE_CHANGED") {
          setConfirmed(false);
          setStale(true);
        }
        throw new Error(result.error ?? "Die reguläre Besetzung konnte nicht gespeichert werden.");
      }
      onSaved(result.plan as StaffingPlan);
      setMessage("Reguläre Personalbesetzung separat gespeichert.");
      setEditing(false);
      setConfirmed(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Die reguläre Besetzung konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  async function copyWeek() {
    if (!savedPlan || saving) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/office/organization-plans", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ copyFromId: savedPlan.id, startDate: copyWeekStart, endDate: addDays(copyWeekStart, 6) }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Die Wochenkopie konnte nicht erstellt werden.");
      onSaved(result.plan as StaffingPlan);
      setMessage("Wochenkopie mit derselben regulären Funktionsbesetzung erstellt.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Die Wochenkopie konnte nicht erstellt werden.");
    } finally {
      setSaving(false);
    }
  }

  const peopleById = new Map(roster.map((person) => [person.id, person]));
  const shiftsByPerson = new Map<string, typeof shifts>();
  for (const shift of shifts) {
    const entries = shiftsByPerson.get(shift.personId) ?? [];
    entries.push(shift);
    shiftsByPerson.set(shift.personId, entries);
  }
  const unresolvedPeople = roster.filter((person) => !shiftsByPerson.has(person.id));

  return (
    <section className="organization-plan-staffing" aria-labelledby="regular-staffing-heading">
      <header className="organization-plan-staffing-header">
        <div>
          <h3 id="regular-staffing-heading">{saved ? "Reguläre Personalbesetzung" : "Personalbesetzung aus Dienstplan übernehmen"}</h3>
          <p>{saved ? `Referenzwoche ${formatPlanningDate(saved.source.period.startDate)} bis ${formatPlanningDate(saved.source.period.endDate)} · TimeMonkey` : `Wunschorganisation: ${sourceWish?.title ?? ""}`}</p>
        </div>
        <div className="organization-plan-actions">
          {saved && canEdit && !editing && <button type="button" onClick={() => { setEditing(true); setMessage(""); }}>Besetzung bearbeiten</button>}
          <button type="button" className="button-subtle" onClick={onClose}>Zur Planung</button>
        </div>
      </header>

      {saved ? <>
        <p className="planning-caption">Die Funktionsbesetzung ist separat gespeichert. Die Wunschorganisation und der bestätigte TimeMonkey-Referenzabruf bleiben unverändert; Wochenkopien verwenden dieselben lokalen Zeitsegmente.</p>
        <section className="organization-plan-staffing-compare" aria-labelledby="staffing-compare-heading">
          <h4 id="staffing-compare-heading">Aktuellen Dienstplan abgleichen</h4>
          <div className="organization-plan-actions">
            <label>Vergleichswoche ab <input type="date" value={comparisonWeekStart} onChange={(event) => setComparisonWeekStart(getWeekDateKeys(event.target.value)[0])} /></label>
            <button type="button" disabled={loading} onClick={() => void fetchWeek(comparisonWeekStart, true)}>Aktuelle Woche laden</button>
          </div>
          {comparison && <>
            {comparison.coverageUnproven && <p role="status">Der Abruf enthält nur gelieferte/veröffentlichte Zeiten. Nicht gelieferte Zeiten gelten nicht als bestätigte Abwesenheit.</p>}
            {comparison.additional.length ? <ul>{comparison.additional.map((item, index) => <li key={`${item.personId}-${item.startMinuteOfWeek}-${index}`}>
              {peopleById.get(item.personId)?.name ?? saved.people.find(({ id }) => id === item.personId)?.name ?? "Planperson"}: {weeklyMinuteLabel(item.startMinuteOfWeek)}–{weeklyMinuteLabel(item.endMinuteOfWeek)} neu geliefert
            </li>)}</ul> : <p>Keine zusätzlichen gelieferten Intervalle im Vergleich.</p>}
            {!comparison.coverageUnproven && comparison.missing.length > 0 && <ul>{comparison.missing.map((item, index) => <li key={`${item.personId}-${index}`}>
              {saved.people.find(({ id }) => id === item.personId)?.name ?? "Planperson"}: {weeklyMinuteLabel(item.startMinuteOfWeek)}–{weeklyMinuteLabel(item.endMinuteOfWeek)} nicht mehr geliefert
            </li>)}</ul>}
          </>}
          {!comparison && comparisonSchedule && <p role="status">{comparisonSchedule.error ?? "Der Abruf ist nicht vergleichbar."}</p>}
        </section>
        {!editing && canEdit && <section className="organization-plan-staffing-copy" aria-label="Personalbesetzung in einer anderen Woche verwenden">
          <label>Neue Woche ab Montag <input type="date" value={copyWeekStart} onChange={(event) => setCopyWeekStart(getWeekDateKeys(event.target.value)[0])} /></label>
          <button type="button" disabled={saving} onClick={() => void copyWeek()}>Grundbesetzung auf diese Woche kopieren</button>
        </section>}
        <div className="organization-plan-staffing-list">
          {saved.people.map((person) => {
            const personShifts = saved.shifts.filter((shift) => shift.personId === person.id);
            return <section key={person.id} aria-label={person.name}>
              <h4>{person.name}</h4>
              {!personShifts.length && <p>Keine Schicht geliefert. Abwesenheit nicht bestätigt.</p>}
              {personShifts.map((shift) => {
                const pieces = segmentsByShift.get(shift.id) ?? [];
                return <div className="organization-plan-staffing-shift" key={shift.id}>
                  <strong>{timeLabel(shift.startAt, shift.timeZone)}–{timeLabel(shift.endAt, shift.timeZone).replace(/^\w+ /, "")}{shift.availabilityUnclear ? " · Verfügbarkeit unklar" : ""}</strong>
                  {pieces.length ? pieces.map((segment) => <div className="organization-plan-staffing-segment" key={segment.id}>
                    {editing ? <>
                      {functionSelect(segment, shift, "Nicht zugeordnet")}
                      <label>Von<input type="datetime-local" step={60} value={formatLocalInput(segment.startAt, shift.timeZone)} onChange={(event) => {
                        const value = parseLocalInput(event.target.value, shift.timeZone);
                        if (value) updateSegment(segment.id, { startAt: value });
                      }} /></label>
                      <label>Bis<input type="datetime-local" step={60} value={formatLocalInput(segment.endAt, shift.timeZone)} onChange={(event) => {
                        const value = parseLocalInput(event.target.value, shift.timeZone);
                        if (value) updateSegment(segment.id, { endAt: value });
                      }} /></label>
                      <button type="button" onClick={() => splitSegment(segment)} disabled={Date.parse(segment.endAt) - Date.parse(segment.startAt) < 120_000}>Aufteilen</button>
                    </> : <>
                      <span>{timeLabel(segment.startAt, shift.timeZone)}–{timeLabel(segment.endAt, shift.timeZone).replace(/^\w+ /, "")}</span>
                      <strong>{functionOptions.find(({ fn }) => fn.id === segment.functionId)?.label ?? "Nicht zugeordnet"}</strong>
                    </>}
                  </div>) : <p>Nicht einer Funktion zugeordnet.</p>}
                  {editing && pieces.length > 1 && <button type="button" className="button-subtle" onClick={() => resetShift(shift)}>Aufteilung zurücksetzen</button>}
                </div>;
              })}
            </section>;
          })}
        </div>
        {editing && <>
          <div className="organization-plan-actions">
            <button type="button" onClick={() => void save()} disabled={saving || !validAssignments}>{saving ? "Speichern …" : "Besetzung speichern"}</button>
            <button type="button" className="button-subtle" onClick={() => { setSegments(saved.assignments.map(({ startAt, endAt, ...assignment }) => ({ ...assignment, startAt, endAt }))); setEditing(false); }}>Abbrechen</button>
          </div>
        </>}
      </> : <>
        <div className="organization-plan-staffing-period">
          <label>Referenzwoche ab Montag <input type="date" value={weekStart} onChange={(event) => {
            setWeekStart(getWeekDateKeys(event.target.value)[0]); setSchedule(null); setConfirmed(false); setStale(false);
          }} /></label>
          <span>{formatPlanningDate(weekStart)}–{formatPlanningDate(addDays(weekStart, 6))}</span>
          <button type="button" onClick={() => void fetchWeek(weekStart)} disabled={loading}>{loading ? "Abruf läuft …" : "TimeMonkey-Woche abrufen"}</button>
        </div>
        {schedule && <>
          <p role="status" className="organization-plan-staffing-warning">TimeMonkey stellt hier nur gelieferte/veröffentlichte Schichten bereit. Nicht gelieferte Zeiten sind unbekannt und werden nicht als Abwesenheit bewertet. Prüfen und bestätigen Sie die Referenzwoche ausdrücklich.</p>
          {unresolvedPeople.length > 0 && <p>Für {unresolvedPeople.map(({ name }) => name).join(", ")} wurde keine Schicht geliefert. Das bestätigt keine Abwesenheit.</p>}
          {roster.map((person) => {
            const personShifts = shiftsByPerson.get(person.id) ?? [];
            return <section className="organization-plan-staffing-person" key={person.id}>
              <h4>{person.name}</h4>
              {!personShifts.length && <p>Keine Schicht geliefert. Abwesenheit nicht bestätigt.</p>}
              {personShifts.map((shift) => {
                const pieces = segmentsByShift.get(shift.id) ?? [];
                return <div className="organization-plan-staffing-shift" key={shift.id}>
                  <strong>{timeLabel(shift.startAt, shift.timeZone)}–{timeLabel(shift.endAt, shift.timeZone).replace(/^\w+ /, "")}{shift.availabilityUnclear ? " · Verfügbarkeit unklar" : ""}</strong>
                  {pieces.map((segment) => <div className="organization-plan-staffing-segment" key={segment.id}>
                    {functionSelect(segment, shift, "Manuell auswählen")}
                    {pieces.length > 1 && <>
                      <label>Von<input type="datetime-local" step={60} value={formatLocalInput(segment.startAt, shift.timeZone)} onChange={(event) => {
                        const value = parseLocalInput(event.target.value, shift.timeZone);
                        if (value) updateSegment(segment.id, { startAt: value });
                      }} /></label>
                      <label>Bis<input type="datetime-local" step={60} value={formatLocalInput(segment.endAt, shift.timeZone)} onChange={(event) => {
                        const value = parseLocalInput(event.target.value, shift.timeZone);
                        if (value) updateSegment(segment.id, { endAt: value });
                      }} /></label>
                    </>}
                    <button type="button" onClick={() => splitSegment(segment)} disabled={Date.parse(segment.endAt) - Date.parse(segment.startAt) < 120_000}>Aufteilen</button>
                  </div>)}
                  {pieces.length > 1 && <button type="button" className="button-subtle" onClick={() => resetShift(shift)}>Aufteilung zurücksetzen</button>}
                </div>;
              })}
            </section>;
          })}
          {!hasUsableSchedule && <p role="alert">{schedule.error ?? "Der geladene Stand ist unvollständig und kann nicht als Referenz bestätigt werden."}</p>}
          {hasUsableSchedule && <label className="organization-plan-staffing-confirm">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            Ich bestätige diese angezeigte Woche als Referenz für die reguläre Personalbesetzung.
          </label>}
          <div className="organization-plan-actions">
            <button type="button" onClick={() => void save()} disabled={saving || !confirmed || stale || !hasUsableSchedule || !validAssignments}>
              {saving ? "Speichern …" : "Reguläre Besetzung separat speichern"}
            </button>
            {stale && <button type="button" className="button-subtle" onClick={() => void fetchWeek(weekStart)}>Abruf erneut laden und prüfen</button>}
          </div>
        </>}
      </>}
      {(error || assignmentError) && <p role="alert">{error || assignmentError}</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
