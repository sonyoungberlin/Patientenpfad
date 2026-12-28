"use client";

import { useMemo, useState } from "react";
import type { PlanningDataResult } from "@/lib/office/planning/types";
import { contentKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";

export type OperationalTask = {
  key: string;
  packageId: string;
  taskId: string;
  ref: OrganizationContentRef;
  title: string;
  context: string;
  date: string;
  time: string;
  groupName: string;
  areaNames: string[];
  personIds: string[];
  assignedPersonId: string | null;
  replacements: { id: string; task: OrganizationContentRef | null; action: OrganizationContentRef | null; actionTitle: string | null;
    groupName: string | null; areaName: string | null; closureAreaName: string | null;
    closure?: { startMinuteOfDay: number; endMinuteOfDay: number } }[];
};

type Person = { id: string; name: string };
type Plan = { id: string; title: string; start_date: string; end_date: string };
type Absence = { personId: string; startDate: string; endDate: string } | null;
type View = "day" | "person" | "area";

export default function OrganizationPlanUserResponse({
  startDate, endDate, plans, selectedId, tasks, people, schedule, scheduleLoading, absence,
  dirty, saving, error, savedMessage, onRangeChange, onPlanSelect, onAssign, onAdoptReplacement, onAbsence, onClearAbsence, onRefresh, onSave,
  shareHref, savedVersion,
}: {
  startDate: string; endDate: string; plans: Plan[]; selectedId: string | null; tasks: OperationalTask[]; people: Person[];
  schedule: PlanningDataResult | null; scheduleLoading: boolean; absence: Absence;
  dirty: boolean; saving: boolean; error: string; savedMessage: string;
  onRangeChange: (start: string, end: string) => void; onPlanSelect: (id: string) => void;
  onAssign: (task: OperationalTask, personId: string | null) => void;
  onAdoptReplacement: (task: OperationalTask, replacementId: string) => void;
  shareHref: string | null; savedVersion: number | null;
  onAbsence: (personId: string, start: string, end: string) => void; onClearAbsence: () => void;
  onRefresh: () => void; onSave: () => void;
}) {
  const [view, setView] = useState<View>("day");
  const [copyStatus, setCopyStatus] = useState("");
  const [absencePersonId, setAbsencePersonId] = useState(people[0]?.id ?? "");
  const [absenceStart, setAbsenceStart] = useState(startDate);
  const [absenceEnd, setAbsenceEnd] = useState(endDate);
  const filteredPlans = plans.filter((plan) => plan.end_date.slice(0, 10) >= startDate && plan.start_date.slice(0, 10) <= endDate);
  const buckets = useMemo(() => {
    const grouped = new Map<string, OperationalTask[]>();
    for (const task of tasks) {
      const keys = view === "day" ? [task.date]
        : view === "area" ? task.areaNames.length ? task.areaNames : ["Ohne Bereich"]
          : task.personIds.length ? task.personIds.map((id) => people.find((person) => person.id === id)?.name ?? "Unbekannte Person") : ["Ohne Zuständigkeit"];
      for (const key of keys) grouped.set(key, [...grouped.get(key) ?? [], task]);
    }
    return [...grouped].sort(([left], [right]) => left.localeCompare(right, "de"));
  }, [people, tasks, view]);
  const schedulePeople = new Map((schedule?.people ?? []).map((person) => [person.id, person.name]));

  return <section className="organization-user-response" aria-labelledby="organization-user-response-heading">
    <header className="organization-user-response-header">
      <div><h2 id="organization-user-response-heading">Auf Änderungen reagieren</h2>
        <p>Vorgesehene Organisation öffnen, Auswirkungen prüfen und einen separaten operativen Plan erstellen.</p></div>
    </header>

    <div className="organization-user-period">
      <label>Von <input type="date" value={startDate} max={endDate} onChange={(event) => onRangeChange(event.target.value, endDate)} /></label>
      <label>Bis <input type="date" value={endDate} min={startDate} max={startDate ? addDays(startDate, 6) : undefined}
        onChange={(event) => onRangeChange(startDate, event.target.value)} /></label>
      <label className="organization-user-plan-select">Vorgesehene Organisation
        <select value={selectedId ?? ""} disabled={saving} onChange={(event) => onPlanSelect(event.target.value)}>
          <option value="">Organisation für diesen Zeitraum auswählen</option>
          {filteredPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
        </select>
      </label>
    </div>

    {!selectedId ? <p className="organization-user-empty">Für diesen Zeitraum ist noch keine Organisation geöffnet.</p> : <>
      <section className="organization-user-source" aria-label="Externer Dienstplan">
        <div><strong>Externer Dienstplan</strong>
          <span>{scheduleLoading ? "Wird abgeglichen …" : schedule?.status === "demo" ? "Nur Beispieldaten verfügbar"
            : schedule?.provider ? `${schedule.provider === "TIMEMONKEY" ? "TimeMonkey" : "Google Kalender"} · ${schedule.shifts.length} Schichten`
              : schedule?.error ?? "Keine verbundene Dienstplanquelle"}</span>
        </div>
        <button type="button" onClick={onRefresh} disabled={scheduleLoading}>Dienstplan abgleichen</button>
        {schedule?.error && schedule.status !== "demo" && <p role="status">{schedule.error} Ein Personalausfall kann trotzdem als Annahme geprüft werden.</p>}
        {schedule?.shifts.length ? <details><summary>Gelieferte Schichten ansehen</summary><ul>
          {schedule.shifts.map((shift) => <li key={shift.id}>{schedulePeople.get(shift.personId) ?? "Planperson"} · {shift.startDate} {shift.startTime}–{shift.endDate === shift.startDate ? "" : `${shift.endDate} `}{shift.endTime}</li>)}
        </ul></details> : null}
      </section>

      <section className="organization-user-absence" aria-label="Personalausfall annehmen">
        <strong>Personalausfall annehmen</strong>
        <label>Person <select value={absencePersonId} onChange={(event) => setAbsencePersonId(event.target.value)}>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label>
        <label>Von <input type="date" min={startDate} max={endDate} value={absenceStart} onChange={(event) => setAbsenceStart(event.target.value)} /></label>
        <label>Bis <input type="date" min={absenceStart} max={endDate} value={absenceEnd} onChange={(event) => setAbsenceEnd(event.target.value)} /></label>
        <button type="button" disabled={!absencePersonId || absenceStart < startDate || absenceEnd > endDate || absenceEnd < absenceStart}
          onClick={() => onAbsence(absencePersonId, absenceStart, absenceEnd)}>Ausfall prüfen</button>
        {absence && <><p role="status">{people.find((person) => person.id === absence.personId)?.name ?? "Person"} fällt vom {absence.startDate} bis {absence.endDate} aus. Die Annahme verändert keinen gespeicherten Plan.</p>
          <button type="button" className="button-subtle" onClick={onClearAbsence}>Annahme entfernen</button></>}
      </section>

      <section className="organization-user-tasks" aria-labelledby="organization-user-tasks-heading">
        <header><h3 id="organization-user-tasks-heading">Aufgaben der Organisation</h3>
          <div className="organization-user-views" role="group" aria-label="Aufgaben gruppieren">
            {([ ["day", "Tag"], ["person", "Person"], ["area", "Bereich"] ] as const).map(([key, label]) =>
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
          </div>
        </header>
        {buckets.length ? <div className="organization-user-task-groups">{buckets.map(([label, entries]) => <section key={label}>
          <h4>{view === "day" ? formatDate(label) : label}</h4>
          <ul>{entries.map((task) => <li key={task.key}>
            <div><strong>{task.title}</strong>{task.context && <span>{task.context}</span>}
              <small>{task.date} · {task.time} · {task.groupName}{task.areaNames.length ? ` · ${task.areaNames.join(", ")}` : ""}</small>
              {task.ref.kind === "process" && <a href={`/practice/catalog/${encodeURIComponent(task.ref.id)}`}>Arbeitsprozess öffnen</a>}
              {task.replacements.filter((rule) => !rule.task || contentKey(rule.task) === contentKey(task.ref)).map((rule) => <div key={rule.id}>
                <small>Vorbereitete Ersatzlösung{rule.actionTitle ? `: ${rule.actionTitle}` : ""}
                  {rule.groupName ? ` · Alternative Gruppe: ${rule.groupName}` : ""}
                  {rule.areaName ? ` · Alternativer Bereich: ${rule.areaName}` : ""}
                  {rule.closure ? ` · ${rule.closureAreaName ?? "Bereich"} geschlossen ${formatClock(rule.closure.startMinuteOfDay)}–${formatClock(rule.closure.endMinuteOfDay)}` : ""}</small>
                {rule.action && <button type="button" onClick={() => onAdoptReplacement(task, rule.id)}>Ersatzhandlung übernehmen</button>}
              </div>)}
            </div>
            <label>Zuständigkeit <select aria-label={`Zuständigkeit für ${task.title}`} value={task.assignedPersonId ?? "__default__"}
              onChange={(event) => onAssign(task, event.target.value === "__default__" ? null : event.target.value)}>
              <option value="__default__">Vorgesehene Teamzuordnung</option>
              {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select></label>
          </li>)}</ul>
        </section>)}</div> : <p>Für diesen Zeitraum sind keine Aufgaben hinterlegt.</p>}
      </section>

      {error && <p className="organization-plan-warning" role="alert">{error}</p>}
      {savedMessage && <p role="status">{savedMessage}</p>}
      {shareHref && savedVersion !== null && <section className="organization-user-share" aria-label="Praxisintern teilen">
        <div><strong>Gespeicherter Teamstand · Version {savedVersion}</strong><a href={shareHref}>Teamansicht öffnen</a></div>
        <button type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(new URL(shareHref, window.location.origin).toString());
            setCopyStatus("Praxisinterner Link kopiert.");
          } catch {
            setCopyStatus("Kopieren nicht möglich. Teamansicht öffnen und den Link aus der Adresszeile verwenden.");
          }
        }}>Praxisinternen Link kopieren</button>
        {copyStatus && <small role="status">{copyStatus}</small>}
      </section>}
      <footer className="organization-user-savebar"><span>{dirty ? "Operative Änderungen noch nicht gespeichert" : "Ausgangsorganisation unverändert"}</span>
        <button type="button" onClick={onSave} disabled={!dirty || saving}>{saving ? "Wird gespeichert …" : "Operativen Plan separat speichern"}</button>
      </footer>
    </>}
  </section>;
}

function addDays(date: string, count: number): string {
  const result = new Date(`${date}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() + count);
  return result.toISOString().slice(0, 10);
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00Z`));
}

function formatClock(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}