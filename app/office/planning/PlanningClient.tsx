"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  addDays,
  formatPlanningDate,
  getIsoWeekNumber,
  getTodayDateInTimeZone,
  getWeekDateKeys,
} from "@/lib/office/planning/dates";
import { getSyntheticShiftsForRange, SAMPLE_PEOPLE } from "@/lib/office/planning/sampleData";
import {
  countPeopleAtMinute,
  getDayStaffingSummary,
  getShiftSegmentsForDate,
  layoutShiftLanes,
} from "@/lib/office/planning/schedule";
import type { PlanningDataResult, PlanningPerson, PlanningShift } from "@/lib/office/planning/types";
import OrganizationPlansPanel from "@/components/office/OrganizationPlansPanel";

type PlanningClientProps = {
  initialDate: string;
  initialData?: PlanningDataResult;
  organizationPlanningEnabled?: boolean;
  initialWeekdays?: number[];
  canSetWeekdays?: boolean;
};

type PlanningView = "day" | "week" | "plans";
type PeopleGroup = { id: string | null; name?: string; people: PlanningPerson[] };

const DAY_START_MINUTE = 6 * 60;
const DAY_END_MINUTE = 24 * 60;
const HOUR_HEIGHT = 48;
const HOUR_LABELS = Array.from({ length: 18 }, (_, index) => index + 6);
const HALF_HOUR_SLOTS = Array.from({ length: 36 }, (_, index) => index);
const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

function timeFromMinute(minute: number): string {
  const normalized = minute % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

function getPersonShifts(shifts: PlanningShift[], personId: string, date: string) {
  return getShiftSegmentsForDate(shifts, date)
    .filter((segment) => segment.shift.personId === personId)
    .sort((a, b) => a.startMinute - b.startMinute);
}

function getWeekRangeLabel(weekDates: string[]): string {
  const start = formatPlanningDate(weekDates[0], { day: "numeric", month: "short" });
  const end = formatPlanningDate(weekDates[6], { day: "numeric", month: "short", year: "numeric" });
  return `${start} – ${end}`;
}

function getDayColumnStyle(personCount: number, grouped: boolean): CSSProperties {
  return {
    gridTemplateColumns: `56px repeat(${personCount}, minmax(148px, 1fr))`,
    minWidth: `${56 + personCount * 148}px`,
    gridTemplateRows: `${grouped ? "1.75rem " : ""}56px ${HOUR_LABELS.length * HOUR_HEIGHT}px`,
  };
}

function DayView({
  date,
  groups,
  shifts,
  coverageUnproven,
}: {
  date: string;
  groups: PeopleGroup[];
  shifts: PlanningShift[];
  coverageUnproven?: boolean;
}) {
  const dateShifts = getShiftSegmentsForDate(shifts, date);
  const lanes = layoutShiftLanes(dateShifts).filter(
    (item) => item.endMinute > DAY_START_MINUTE && item.startMinute < DAY_END_MINUTE,
  );
  const confirmed = shifts.filter(({ availabilityUnclear }) => !availabilityUnclear);
  const summary = getDayStaffingSummary(confirmed, date);
  const grouped = groups.some(({ name }) => name !== undefined);
  let nextColumn = 2;
  const columns = groups.flatMap((group) => group.people.map((person, index) => ({
    person, column: nextColumn++, group, first: index === 0, key: JSON.stringify([group.id, person.id]),
  })));
  const headingRow = grouped ? 2 : 1;
  const boardStyle = getDayColumnStyle(columns.length, grouped);

  return (
    <>
      <section className="planning-staffing-summary" aria-label="Geplante Besetzung">
        <strong>Geplante Besetzung</strong>
        <span>{coverageUnproven ? "Belegt: mindestens" : "Höchster Wert:"} {summary.maximum} gleichzeitig eingeplant</span>
        {!coverageUnproven && <span>Niedrigster Wert: {summary.minimum} gleichzeitig eingeplant</span>}
        <div className="planning-staffing-strip" role="img" aria-label="Anzahl geplanter Personen im Tagesverlauf">
          {HALF_HOUR_SLOTS.map((slot) => {
            const minute = DAY_START_MINUTE + slot * 30;
            const count = countPeopleAtMinute(confirmed, date, minute);
            return (
              <span
                className={`planning-staffing-slot planning-staffing-level-${Math.min(count, 5)}`}
                key={slot}
                title={`${timeFromMinute(minute)}–${timeFromMinute(minute + 30)}: ${coverageUnproven ? (count ? `mindestens ${count} eingeplant` : "Planung unklar") : `${count} eingeplant`}`}
              >
                {slot % 2 === 0 ? count || "" : ""}
              </span>
            );
          })}
        </div>
        <div className="planning-staffing-hours" aria-hidden="true">
          {HOUR_LABELS.map((hour) => <span key={hour}>{String(hour).padStart(2, "0")}</span>)}
        </div>
      </section>

      <div className="planning-day-scroll">
        <div className={`planning-day-board${grouped ? " planning-day-grouped" : ""}`} style={boardStyle}>
          <div className="planning-day-corner" style={{ gridColumn: 1, gridRow: headingRow }} aria-hidden="true">Zeit</div>
          {columns.map(({ person, column, group, first, key }) => (
            <Fragment key={key}>
            {first && group.name && <div className="planning-area-heading" title={group.name} style={{ gridColumn: `${column} / span ${group.people.length}`, gridRow: 1 }}>{group.name}</div>}
            <div
              className="planning-person-heading"
              style={{ gridColumn: column, gridRow: headingRow }}
              title={person.name}
            >
              <span className="planning-person-swatch" style={{ backgroundColor: person.color }} aria-hidden="true" />
              <span><strong>{person.initials}</strong><small>{person.name}</small></span>
            </div>
            </Fragment>
          ))}

          <div className="planning-time-axis" style={{ gridColumn: 1, gridRow: headingRow + 1 }}>
            {HOUR_LABELS.map((hour) => (
              <span key={hour} style={{ top: (hour - 6) * HOUR_HEIGHT }}>
                {String(hour).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {columns.map(({ person, column, key }) => (
            <div
              className="planning-person-column"
              key={key}
              style={{ gridColumn: column, gridRow: headingRow + 1 }}
              aria-label={`${person.name}, feste Spalte`}
            >
              {lanes
                .filter((item) => item.shift.personId === person.id)
                .map((item) => {
                  const visibleStart = Math.max(item.startMinute, DAY_START_MINUTE);
                  const visibleEnd = Math.min(item.endMinute, DAY_END_MINUTE);
                  const top = ((visibleStart - DAY_START_MINUTE) / 60) * HOUR_HEIGHT;
                  const height = Math.max(22, ((visibleEnd - visibleStart) / 60) * HOUR_HEIGHT - 3);
                  return (
                    <div
                      className="planning-shift-block"
                      key={item.shift.id}
                      style={{
                        top,
                        height,
                        left: `calc(${(item.lane / item.laneCount) * 100}% + 3px)`,
                        width: `calc(${100 / item.laneCount}% - 6px)`,
                        backgroundColor: person.color,
                      }}
                      title={`${person.name}: ${item.shift.startTime}–${item.shift.endTime}${item.shift.availabilityUnclear ? " (Verfügbarkeit unklar)" : ""}`}
                    >
                      <strong>{item.shift.startTime}–{item.shift.endTime}</strong>
                      <span>{person.initials}{item.shift.availabilityUnclear ? " · unklar" : ""}</span>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
      {coverageUnproven && dateShifts.filter(({ startMinute, endMinute }) => startMinute < DAY_START_MINUTE || endMinute > DAY_END_MINUTE).map(({ shift }) => (
        <p className="planning-caption" key={shift.id}>{columns.find(({ person }) => person.id === shift.personId)?.person.name}: {shift.startTime}–{shift.endTime}{shift.availabilityUnclear ? " (Verfügbarkeit unklar)" : ""}</p>
      ))}
      <p className="planning-caption">Alle Werte zeigen geplante Schichten, keine tatsächliche Anwesenheit.</p>
    </>
  );
}

function WeekView({
  weekDates,
  groups,
  shifts,
  coverageUnproven,
}: {
  weekDates: string[];
  groups: PeopleGroup[];
  shifts: PlanningShift[];
  coverageUnproven?: boolean;
}) {
  const confirmed = shifts.filter(({ availabilityUnclear }) => !availabilityUnclear);
  return (
    <div className="planning-week-content">
      <div className="planning-week-scroll">
        <div className="planning-week-matrix" style={{ "--visible-days": weekDates.length } as CSSProperties}>
          <div className="planning-week-heading planning-week-person-label">Person</div>
          {weekDates.map((date) => {
            const summary = getDayStaffingSummary(confirmed, date);
            const planned = getShiftSegmentsForDate(shifts, date).length;
            return (
              <div className="planning-week-heading" key={date}>
                <strong>{formatPlanningDate(date, { weekday: "short" })}</strong>
                <span>{formatPlanningDate(date, { day: "numeric", month: "short" })}</span>
                <small>{coverageUnproven ? (summary.maximum ? `Mindestens ${summary.maximum} gleichzeitig` : "Planung unklar") : `${summary.maximum} gleichzeitig · ${planned} Schichten`}</small>
              </div>
            );
          })}

          {groups.map((group) => <Fragment key={group.id ?? "ungrouped"}>
            {group.name && <div className="planning-area-heading" style={{ gridColumn: "1 / -1" }}>{group.name}</div>}
            {group.people.map((person) => (
            <div className="planning-week-row" key={person.id}>
              <div className="planning-week-person">
                <span className="planning-person-swatch" style={{ backgroundColor: person.color }} aria-hidden="true" />
                <span><strong>{person.initials}</strong><small>{person.name}</small></span>
              </div>
              {weekDates.map((date) => {
                const personShifts = getPersonShifts(shifts, person.id, date);
                return (
                  <div className="planning-week-cell" key={`${person.id}-${date}`}>
                    <strong className="planning-week-cell-date">{formatPlanningDate(date, { weekday: "short", day: "numeric", month: "short" })}</strong>
                    {personShifts.length === 0 ? (
                      <span className="planning-no-shift">{coverageUnproven ? "Planung unklar" : "Keine Schicht"}</span>
                    ) : personShifts.map((segment) => (
                      <span className="planning-week-shift" key={segment.shift.id} style={{ borderLeftColor: person.color }}>
                        {segment.shift.startTime}–{segment.shift.endTime}{segment.shift.availabilityUnclear ? " · Verfügbarkeit unklar" : ""}
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
            ))}
          </Fragment>)}
        </div>
      </div>

      <section className="planning-week-staffing" aria-labelledby="week-staffing-heading">
        <h3 id="week-staffing-heading">Gleichzeitig eingeplante Personen</h3>
        <div className="planning-week-time-scroll">
          <div className="planning-week-time-grid">
            <div className="planning-week-time-label" />
            {HALF_HOUR_SLOTS.map((slot) => (
              <span className="planning-week-time-tick" key={slot}>
                {slot % 2 === 0 ? String(6 + slot / 2).padStart(2, "0") : ""}
              </span>
            ))}
            {weekDates.map((date) => (
              <div className="planning-week-time-row" key={date}>
                <strong>{formatPlanningDate(date, { weekday: "short" })}</strong>
                {HALF_HOUR_SLOTS.map((slot) => {
                  const count = countPeopleAtMinute(confirmed, date, DAY_START_MINUTE + slot * 30);
                  return (
                    <span
                      className={`planning-staffing-slot planning-staffing-level-${Math.min(count, 5)}`}
                      key={slot}
                      title={`${formatPlanningDate(date, { weekday: "long", day: "numeric", month: "long" })}, ${String(6 + Math.floor(slot / 2)).padStart(2, "0")}:${slot % 2 ? "30" : "00"}: ${coverageUnproven ? (count ? `mindestens ${count} eingeplant` : "Planung unklar") : `${count} eingeplant`}`}
                    >
                      {count || ""}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <p className="planning-caption">Die Anzeige ist neutral und enthält keine Sollbesetzung.</p>
      </section>
    </div>
  );
}

function ColumnOrderControls({
  people,
  selectedPersonId,
  onSelect,
  onMove,
}: {
  people: PlanningPerson[];
  selectedPersonId: string;
  onSelect: (id: string) => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const position = people.findIndex((person) => person.id === selectedPersonId);
  return (
    <details className="planning-order-controls">
      <summary>Personenreihenfolge ändern</summary>
      <div className="planning-order-actions">
        <label htmlFor="planning-person-order">Person</label>
        <select id="planning-person-order" value={selectedPersonId} onChange={(event) => onSelect(event.target.value)}>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
        <button type="button" title="Weiter nach oben" aria-label="Person in der Spaltenreihenfolge nach oben verschieben" onClick={() => onMove(-1)} disabled={position <= 0}>↑</button>
        <button type="button" title="Weiter nach unten" aria-label="Person in der Spaltenreihenfolge nach unten verschieben" onClick={() => onMove(1)} disabled={position < 0 || position >= people.length - 1}>↓</button>
      </div>
    </details>
  );
}

export default function PlanningClient({ initialDate, initialData, organizationPlanningEnabled = false, initialWeekdays, canSetWeekdays = false }: PlanningClientProps) {
  const [weekdays, setWeekdays] = useState(initialWeekdays?.length ? initialWeekdays : [0, 1, 2, 3, 4, 5, 6]);
  const [weekdayDraft, setWeekdayDraft] = useState(weekdays);
  const [showAllDays, setShowAllDays] = useState(false);
  const [savingWeekdays, setSavingWeekdays] = useState(false);
  const [weekdaysMessage, setWeekdaysMessage] = useState("");
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [view, setView] = useState<PlanningView>("day");
  const [areaId, setAreaId] = useState("");
  const [lastScheduleView, setLastScheduleView] = useState<"day" | "week">("day");
  const [planningData, setPlanningData] = useState<PlanningDataResult>(() => initialData ?? {
    status: "demo",
    provider: null,
    people: SAMPLE_PEOPLE,
    shifts: getSyntheticShiftsForRange(
      getWeekDateKeys(initialDate)[0],
      getWeekDateKeys(initialDate)[6],
    ),
  });
  const [peopleOrder, setPeopleOrder] = useState(() =>
    [...(initialData?.people ?? SAMPLE_PEOPLE)].sort((a, b) => a.position - b.position).map((person) => person.id),
  );
  const [selectedPersonId, setSelectedPersonId] = useState((initialData?.people ?? SAMPLE_PEOPLE)[0]?.id ?? "");
  const [isLoading, setIsLoading] = useState(false);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const sourcePeople = [...planningData.people].sort((a, b) => a.position - b.position);
  const people = [
    ...peopleOrder.flatMap((id) => {
      const person = sourcePeople.find((candidate) => candidate.id === id);
      return person ? [person] : [];
    }),
    ...sourcePeople.filter((person) => !peopleOrder.includes(person.id)),
  ];
  const activePersonId = people.some((person) => person.id === selectedPersonId)
    ? selectedPersonId
    : people[0]?.id ?? "";
  const areas = planningData.areas ?? [];
  const selectedArea = areas.find((area) => area.id === areaId);
  const areaIds = new Set(areas.map(({ id }) => id));
  const visiblePeople = selectedArea ? people.filter((person) => person.areaIds?.includes(selectedArea.id)) : people;
  const groups: PeopleGroup[] = selectedArea || !areas.length ? [{ id: null, people: visiblePeople }] : [
    ...areas.map((area) => ({ ...area, people: people.filter((person) => person.areaIds?.includes(area.id)) })),
    { id: null, name: "Ohne Funktionsbereich", people: people.filter((person) => !person.areaIds?.some((id) => areaIds.has(id))) },
  ].filter((group) => group.people.length);
  const weekDates = getWeekDateKeys(selectedDate);
  const visibleWeekDates = weekDates.filter((_, index) => showAllDays || weekdays.includes(index));

  async function saveWeekdays() {
    setSavingWeekdays(true);
    setWeekdaysMessage("");
    try {
      const response = await fetch("/api/office/planning", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekdays: weekdayDraft }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error);
      setWeekdays(result.weekdays);
      setShowAllDays(false);
      setWeekdaysMessage("Praxisweite Standardansicht gespeichert.");
    } catch (error) {
      setWeekdaysMessage(error instanceof Error && error.message ? error.message : "Standardansicht konnte nicht gespeichert werden.");
    } finally {
      setSavingWeekdays(false);
    }
  }
  const weekStartDate = weekDates[0];
  const weekEndDate = weekDates[6];
  const organizationStartDate = lastScheduleView === "week" ? weekDates[0] : selectedDate;
  const organizationEndDate = lastScheduleView === "week" ? weekDates[6] : selectedDate;
  const rangeKey = `${weekStartDate}:${weekEndDate}`;
  const initialWeekDates = getWeekDateKeys(initialDate);
  const lastRequestedRange = useRef({
    rangeKey: `${initialWeekDates[0]}:${initialWeekDates[6]}`,
    refreshRequest: 0,
  });
  const visiblePersonIds = new Set(visiblePeople.map(({ id }) => id));
  const shifts = selectedArea ? planningData.shifts.filter(({ personId }) => visiblePersonIds.has(personId)) : planningData.shifts;

  useEffect(() => {
    if (rangeKey === lastRequestedRange.current.rangeKey && refreshRequest === lastRequestedRange.current.refreshRequest) return;
    lastRequestedRange.current = { rangeKey, refreshRequest };
    const controller = new AbortController();
    setIsLoading(true);
    void fetch(`/api/office/planning?start=${weekStartDate}&end=${weekEndDate}`, {
      signal: controller.signal,
      cache: "no-store",
    }).then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok || !payload.data) {
        throw new Error(typeof payload?.error === "string" ? payload.error : "Planungsdaten konnten nicht geladen werden.");
      }
      setPlanningData(payload.data as PlanningDataResult);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setPlanningData((current) => ({
        status: "error",
        provider: current.provider,
        people: [],
        shifts: [],
        error: error instanceof Error ? error.message : "Planungsdaten konnten nicht geladen werden.",
      }));
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false);
    });
    return () => controller.abort();
  }, [rangeKey, refreshRequest, weekStartDate, weekEndDate]);

  function movePerson(direction: -1 | 1) {
    const currentOrder = people.map((person) => person.id);
    const index = currentOrder.indexOf(activePersonId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= currentOrder.length) return;
    const next = [...currentOrder];
    [next[index], next[target]] = [next[target], next[index]];
    setPeopleOrder(next);
  }

  const dateLabel = formatPlanningDate(selectedDate);
  const rangeLabel = getWeekRangeLabel(weekDates);

  return (
    <main className="planning-page">
      <header className="planning-page-header">
        <div>
          <h1>Personal- und Organisationsplanung</h1>
          <p className="text-muted">Vorausschauende Übersicht geplanter Schichten und betrieblicher Abläufe.</p>
        </div>
        {planningData.status === "demo" ? (
          <span className="planning-preview-badge">Vorschau · Beispieldaten</span>
        ) : planningData.provider ? (
          <span className="planning-preview-badge">{planningData.provider === "TIMEMONKEY" ? "TimeMonkey" : "Google Kalender"} · Nur Lesezugriff</span>
        ) : null}
      </header>

      <nav className="planning-tabs" aria-label="Planungsbereiche">
        <button type="button" aria-pressed={view === "day" || view === "week"} onClick={() => setView(lastScheduleView)}>Schichtübersicht</button>
        {organizationPlanningEnabled && <button type="button" aria-pressed={view === "plans"} onClick={() => setView("plans")}>Direkter Organisationsabgleich</button>}
      </nav>

      {organizationPlanningEnabled && <div hidden={view !== "plans"}>
        <OrganizationPlansPanel active={view === "plans"} initialStartDate={organizationStartDate} initialEndDate={organizationEndDate} />
      </div>}
      {view !== "plans" && (
        <section className="planning-schedule" aria-labelledby="planning-date-heading">
          <div className="planning-toolbar">
            <div className="planning-view-switch" aria-label="Ansicht wählen">
              <button type="button" aria-pressed={view === "day"} onClick={() => { setLastScheduleView("day"); setView("day"); }}>Tag</button>
              <button type="button" aria-pressed={view === "week"} onClick={() => { setLastScheduleView("week"); setView("week"); }}>Woche</button>
            </div>
            <div className="planning-date-controls">
              <button type="button" aria-label={view === "day" ? "Vorheriger Tag" : "Vorherige Woche"} title={view === "day" ? "Vorheriger Tag" : "Vorherige Woche"} onClick={() => setSelectedDate((date) => addDays(date, view === "day" ? -1 : -7))}>←</button>
              <label className="planning-date-input-label" htmlFor="planning-date">{view === "day" ? "Datum" : "Woche"}</label>
              <input id="planning-date" type="date" value={selectedDate} onChange={(event) => event.target.value && setSelectedDate(event.target.value)} />
              <button type="button" aria-label={view === "day" ? "Nächster Tag" : "Nächste Woche"} title={view === "day" ? "Nächster Tag" : "Nächste Woche"} onClick={() => setSelectedDate((date) => addDays(date, view === "day" ? 1 : 7))}>→</button>
              <button type="button" onClick={() => setSelectedDate(getTodayDateInTimeZone())}>Heute</button>
              <button type="button" onClick={() => setRefreshRequest((request) => request + 1)} disabled={isLoading}>Aktualisieren</button>
            </div>
            {areas.length > 0 && <label className="planning-area-filter">Funktionsbereich <select value={selectedArea?.id ?? ""} onChange={(event) => setAreaId(event.target.value)}>
              <option value="">Alle Bereiche</option>
              {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
            </select></label>}
            {people.length > 0 && (
              <ColumnOrderControls
                people={people}
                selectedPersonId={activePersonId}
                onSelect={setSelectedPersonId}
                onMove={movePerson}
              />
            )}
          </div>

          <div className="planning-date-heading-row">
            <h2 id="planning-date-heading">{view === "day" ? dateLabel : rangeLabel}</h2>
            {view === "week" && <span className="text-muted">Kalenderwoche {getIsoWeekNumber(weekDates[0])}</span>}
          </div>

          {view === "week" && <div className="planning-week-options">
            {weekdays.length < 7 && <button type="button" aria-pressed={showAllDays} onClick={() => setShowAllDays(!showAllDays)}>
              {showAllDays ? "Standardtage anzeigen" : "Ausgeblendete Tage einblenden"}
            </button>}
            {canSetWeekdays && <details><summary>Praxisweite Standardtage</summary>
              <fieldset className="organization-plan-checks" disabled={savingWeekdays}><legend>Wochentage in der Standardansicht</legend>
                {WEEKDAYS.map((day, index) => <label key={day}><input type="checkbox" checked={weekdayDraft.includes(index)}
                  onChange={(event) => { setWeekdaysMessage(""); setWeekdayDraft(event.target.checked ? [...weekdayDraft, index].sort() : weekdayDraft.filter((value) => value !== index)); }} />{day}</label>)}
              </fieldset>
              <button type="button" disabled={savingWeekdays || !weekdayDraft.length || weekdayDraft.join() === weekdays.join()} onClick={() => void saveWeekdays()}>Standardtage speichern</button>
              {!weekdayDraft.length && <p>Mindestens einen Wochentag auswählen.</p>}
              {weekdaysMessage && <p role="status">{weekdaysMessage}</p>}
            </details>}
          </div>}

          {!isLoading && planningData.coverageUnproven && <p role="status">{planningData.error}</p>}
          {isLoading ? (
            <p role="status">Planungsdaten werden geladen …</p>
          ) : (planningData.status === "incomplete" && !planningData.coverageUnproven) ||
            planningData.status === "not_configured" ||
            planningData.status === "authorization_error" ||
            planningData.status === "error" ? (
            <section className="planning-placeholder" role="alert">
              <h2>{planningData.status === "incomplete"
                ? "Der Schichtplanabruf war unvollständig"
                : planningData.status === "not_configured"
                  ? "Keine verfügbare Schichtplanquelle"
                  : planningData.status === "authorization_error"
                    ? "Autorisierung erforderlich"
                    : "Schichtplandaten konnten nicht geladen werden"}</h2>
              <p>{planningData.error}</p>
              <p>Bitte wenden Sie sich an eine Person mit Zugriff auf die Praxisverwaltung.</p>
            </section>
          ) : planningData.provider && people.length === 0 ? (
            <section className="planning-placeholder" role="status">
              <h2>Planpersonen fehlen</h2>
              <p>Die Praxisverwaltung muss Planpersonen und Dienstplanzuordnungen einrichten.</p>
            </section>
          ) : selectedArea && !visiblePeople.length ? (
            <p role="status">Diesem Funktionsbereich sind keine Planpersonen zugeordnet.</p>
          ) : view === "day" ? (
            <DayView date={selectedDate} groups={groups} shifts={shifts} coverageUnproven={planningData.coverageUnproven} />
          ) : (
            <WeekView weekDates={visibleWeekDates} groups={groups} shifts={shifts} coverageUnproven={planningData.coverageUnproven} />
          )}
        </section>
      )}
    </main>
  );
}