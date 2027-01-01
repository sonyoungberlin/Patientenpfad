"use client";

import { useMemo, useState, type ReactNode } from "react";
import OrganizationPlanPicker, { type OrganizationPlanListItem } from "./OrganizationPlanPicker";
import type { PlanningDataResult } from "@/lib/office/planning/types";
import { contentKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";

export type OperationalTask = {
  key: string;
  packageId: string;
  taskId: string;
  ref: OrganizationContentRef;
  title: string;
  processId?: string;
  chainTitle?: string;
  possible?: boolean;
  eligibleIds?: string[];
  branches?: { id: string; label: string }[];
  context: string;
  date: string;
  time: string;
  groupName: string;
  areaNames: string[];
  personIds: string[];
  assignedPersonId: string | null;
  originalPersonIds?: string[];
  replacementId?: string;
  needsReassignment?: true;
  appliedAbsenceResponse?: { ruleId: string; outcome: "omit" | "restrict" | "alternative"; note?: string };
  excludedAssigneeIds?: string[];
  coverageNote?: string;
  replacements: { id: string; task: OrganizationContentRef | null; action: OrganizationContentRef | null; actionTitle: string | null;
    absenceResponse?: { outcome: "omit" | "restrict" | "alternative"; note?: string };
    groupName: string | null; areaName: string | null; closureAreaName: string | null;
    closure?: { startMinuteOfDay: number; endMinuteOfDay: number } }[];
};

type Person = { id: string; name: string };
type Absence = { personId: string; startDate: string; endDate: string } | null;
type View = "day" | "person" | "area";

export default function OrganizationPlanUserResponse({
  startDate, endDate, operationalPlanTitle, selectedId, tasks, people, schedule, scheduleLoading, absence, impact,
  dirty, saving, opening, error, savedMessage, onPlanSelect, onAssign, onAdoptReplacement, onActivateAbsenceResponse,
  onAbsence, onClearAbsence, onRefresh, onSave, planListRefreshKey, onPlanUpdated, onPlanDeleted,
  shareHref, savedVersion,
}: {
  startDate: string; endDate: string; operationalPlanTitle: string; plans?: OrganizationPlanListItem[]; selectedId: string | null; tasks: OperationalTask[]; people: Person[];
  schedule: PlanningDataResult | null; scheduleLoading: boolean; absence: Absence;
  impact: ReactNode;
  dirty: boolean; saving: boolean; opening: boolean; error: string; savedMessage: string;
  onPlanSelect: (id: string) => void;
  onAssign: (task: OperationalTask, personId: string | null, needsReassignment?: true) => void;
  onAdoptReplacement: (task: OperationalTask, replacementId: string) => void;
  onActivateAbsenceResponse: (task: OperationalTask, replacementId: string) => void;
  shareHref: string | null; savedVersion: number | null;
  onAbsence: (personId: string, start: string, end: string) => void; onClearAbsence: () => void;
  onRefresh: () => void; onSave: () => void;
  planListRefreshKey?: number;
  onPlanUpdated?: (plan: OrganizationPlanListItem) => void;
  onPlanDeleted?: (id: string) => void;
}) {
  const [view, setView] = useState<View>("day");
  const [copyStatus, setCopyStatus] = useState("");
  const [absencePersonId, setAbsencePersonId] = useState(people[0]?.id ?? "");
  const [absenceStart, setAbsenceStart] = useState(startDate);
  const [absenceEnd, setAbsenceEnd] = useState(endDate);
  const affected = absence ? tasks.filter((task) => task.date >= absence.startDate && task.date <= absence.endDate &&
    (task.needsReassignment || task.excludedAssigneeIds?.includes(absence.personId) || task.originalPersonIds?.includes(absence.personId))) : [];
  const openAffected = affected.filter((task) => task.needsReassignment);
  const retainedAffected = affected.filter((task) => !task.needsReassignment && task.personIds.length > 0);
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
  const personBuckets = useMemo(() => {
    const grouped = new Map<string, { id: string; name: string; regular: OperationalTask[]; additional: OperationalTask[] }>();
    for (const task of tasks) for (const personId of task.personIds) {
      const person = people.find(({ id }) => id === personId);
      const entry = grouped.get(personId) ?? { id: personId, name: person?.name ?? "Unbekannte Person", regular: [], additional: [] };
      (!task.replacementId && task.originalPersonIds?.includes(personId) ? entry.regular : entry.additional).push(task);
      grouped.set(personId, entry);
    }
    return [...grouped.values()].sort((left, right) => left.name.localeCompare(right.name, "de"));
  }, [people, tasks]);
  const schedulePeople = new Map((schedule?.people ?? []).map((person) => [person.id, person.name]));
  const taskRow = (task: OperationalTask) => <li key={task.key}>
    <div>{task.processId || task.ref.kind === "process" ? <a href={`/practice/catalog/${encodeURIComponent(task.processId ?? task.ref.id)}`}>{task.title}</a> : <strong>{task.title}</strong>}
      {task.possible && <small>Möglicher Schritt · kein eingeplanter Bedarf</small>}
      {task.time && <small>{task.time}</small>}
      {task.needsReassignment && <small>Offen · neu zu verteilen</small>}
      {task.appliedAbsenceResponse && <small>{task.appliedAbsenceResponse.outcome === "omit" ? "Entfall aktiviert"
        : task.appliedAbsenceResponse.outcome === "restrict" ? "Versorgung eingeschränkt"
          : "Alternative aktiviert"}</small>}
      {task.appliedAbsenceResponse?.note && <small>{task.appliedAbsenceResponse.note}</small>}
      {task.coverageNote && <small>{task.coverageNote}</small>}
      {task.coverageNote && task.personIds.length > 0 && <small>Weiter zuständig: {task.personIds.map((id) => people.find((person) => person.id === id)?.name ?? id).join(", ")}</small>}
      {task.replacements.filter((rule) => !rule.task || contentKey(rule.task) === contentKey(task.ref)).map((rule) => <div key={rule.id}>
        <small>{rule.absenceResponse ? `Vorbereitete Ausfallantwort · ${rule.absenceResponse.outcome === "omit" ? "Entfall"
          : rule.absenceResponse.outcome === "restrict" ? "Versorgungseinschränkung" : "Alternative Aufgabe"}`
          : "Vorbereitete Ersatzlösung"}{rule.actionTitle ? `: ${rule.actionTitle}` : ""}
          {rule.groupName ? ` · Alternative Gruppe: ${rule.groupName}` : ""}
          {rule.areaName ? ` · Alternativer Bereich: ${rule.areaName}` : ""}
          {rule.closure ? ` · ${rule.closureAreaName ?? "Bereich"} geschlossen ${formatClock(rule.closure.startMinuteOfDay)}–${formatClock(rule.closure.endMinuteOfDay)}` : ""}</small>
        {rule.absenceResponse?.note && <small>{rule.absenceResponse.note}</small>}
        {rule.absenceResponse ? absence && task.date >= absence.startDate && task.date <= absence.endDate &&
          (task.needsReassignment || task.excludedAssigneeIds?.includes(absence.personId) || task.originalPersonIds?.includes(absence.personId))
          ? <button type="button" disabled={!!task.appliedAbsenceResponse}
            onClick={() => onActivateAbsenceResponse(task, rule.id)}>{task.appliedAbsenceResponse ? task.appliedAbsenceResponse.ruleId === rule.id
              ? "Ausfallantwort aktiviert" : "Andere Ausfallantwort bereits aktiviert"
              : rule.absenceResponse.outcome === "omit" ? "Aufgabenentfall ausdrücklich aktivieren"
                : rule.absenceResponse.outcome === "restrict" ? "Versorgungseinschränkung ausdrücklich aktivieren"
                  : "Alternative Aufgabe ausdrücklich aktivieren"}</button> : null
          : rule.action && <button type="button" onClick={() => onAdoptReplacement(task, rule.id)}>Ersatzhandlung übernehmen</button>}
      </div>)}
    </div>
    <label>Zuständigkeit <select aria-label={`Zuständigkeit für ${task.title}`} value={task.assignedPersonId ?? (task.needsReassignment ? "__open__" : "__default__")}
      onChange={(event) => {
        const value = event.target.value;
        onAssign(task, value === "__default__" || value === "__open__" ? null : value, value === "__open__" ? true : undefined);
      }}>
      <option value="__default__" disabled={!!absence && !!task.needsReassignment}>Vorgesehene Teamzuordnung</option>
      <option value="__open__">Offen</option>
      {people.filter((person) => !absence || person.id !== absence.personId || task.date < absence.startDate || task.date > absence.endDate)
        .map((person) => <option key={person.id} value={person.id} disabled={task.eligibleIds && (!task.eligibleIds.includes(person.id) || task.excludedAssigneeIds?.includes(person.id))}>{person.name}</option>)}
    </select></label>
  </li>;
  const taskList = (entries: OperationalTask[]) => {
    const chains = new Map<string, OperationalTask[]>();
    for (const task of entries) if (task.chainTitle) {
      const key = JSON.stringify([task.packageId, task.ref.id]);
      chains.set(key, [...chains.get(key) ?? [], task]);
    }
    return <ul>{entries.filter((task) => !task.chainTitle).map(taskRow)}{Array.from(chains, ([key, steps]) => <li key={key}>
      <details><summary>{steps[0].chainTitle} · {steps[0].groupName}</summary>
        {absence && Array.from(new Map(steps.flatMap((step) => step.branches ?? []).map((branch) => [branch.id, branch])), ([id, branch]) => {
          const targets = steps.filter((step) => step.needsReassignment && step.branches?.some((candidate) => candidate.id === id));
          if (!targets.length) return null;
          return <label key={id}>{branch.label} <select value="" aria-label={`Zweig ${branch.label} neu zuordnen`} onChange={(event) => {
            const personId = event.target.value;
            if (personId) for (const task of targets) onAssign(task, personId);
          }}><option value="">Zweig zuordnen</option>{people.filter((person) => person.id !== absence.personId && targets.every((task) =>
            task.eligibleIds?.includes(person.id) && !task.excludedAssigneeIds?.includes(person.id))).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>;
        })}
        <ul>{steps.map(taskRow)}</ul>
      </details>
    </li>)}</ul>;
  };
  const dailyLists = (entries: OperationalTask[]) => {
    const dates = new Map<string, OperationalTask[]>();
    for (const task of entries) dates.set(task.date, [...dates.get(task.date) ?? [], task]);
    return [...dates].sort(([left], [right]) => left.localeCompare(right))
      .map(([date, dailyTasks]) => <section key={date}><h6>{formatDate(date)}</h6>{taskList(dailyTasks)}</section>);
  };
  const allTasks = <>{view === "person" ? personBuckets.length ? <div className="organization-user-task-groups">{personBuckets.map((person) => <section key={person.id}>
    <h4>{person.name}</h4>
    <h5>Reguläre Aufgaben</h5>{person.regular.length ? dailyLists(person.regular) : <p>Keine regulären Aufgaben.</p>}
    <h5>Zusätzliche Aufgaben – {operationalPlanTitle}</h5>{person.additional.length ? dailyLists(person.additional) : <p>Keine zusätzlichen Aufgaben.</p>}
  </section>)}</div> : <p>Für diesen Zeitraum sind keine Aufgaben hinterlegt.</p>
    : buckets.length ? <div className="organization-user-task-groups">{buckets.map(([label, entries]) => <section key={label}>
    {view === "day" ? <><h4>{formatDate(label)}</h4>{taskList(entries)}</> : <><h4>{label}</h4>{dailyLists(entries)}</>}
  </section>)}</div> : <p>Für diesen Zeitraum sind keine Aufgaben hinterlegt.</p>}</>;

  return <section className="organization-user-response" aria-labelledby="organization-user-response-heading">
    <header className="organization-user-response-header">
      <div><h2 id="organization-user-response-heading">Auf Änderungen reagieren</h2>
        <p>Vorgesehene Organisation öffnen, Auswirkungen prüfen und einen separaten operativen Plan erstellen.</p></div>
    </header>

    <div className="organization-user-period">
      <OrganizationPlanPicker canManage={false} selectedId={selectedId} startDate={startDate} endDate={endDate}
        busy={saving || opening} refreshKey={planListRefreshKey} onSelect={onPlanSelect}
        onPlanUpdated={onPlanUpdated} onPlanDeleted={onPlanDeleted} />
    </div>
    {opening && <p role="status">Plan wird geöffnet …</p>}

    {!selectedId ? <p className="organization-user-empty">Noch kein Plan geöffnet.</p> : <div inert={opening}>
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
        <button type="button" disabled={!absencePersonId || !absenceStart || !absenceEnd || absenceStart < startDate || absenceEnd > endDate || absenceEnd < absenceStart}
          onClick={() => onAbsence(absencePersonId, absenceStart, absenceEnd)}>Ausfall prüfen</button>
        {absence && <><p role="status">{people.find((person) => person.id === absence.personId)?.name ?? "Person"} fällt vom {absence.startDate} bis {absence.endDate} aus.
          Offen zur Neuverteilung: {openAffected.length}; mit weiterhin bestehender Zuständigkeit: {retainedAffected.length}.</p>
          <button type="button" className="button-subtle" onClick={onClearAbsence}>Annahme entfernen</button></>}
      </section>

      {absence && <section className="organization-user-tasks" aria-label="Betroffene Aufgaben">
        <h3>Betroffene Aufgaben ({affected.length})</h3>
        {affected.length ? <div className="organization-user-task-groups">{dailyLists(affected)}</div> : <p>Der ausgefallenen Person sind in diesem Zeitraum keine Aufgaben mehr zugeordnet.</p>}
      </section>}
      {impact}
      <section className="organization-user-tasks" aria-labelledby="organization-user-tasks-heading">
        <header><h3 id="organization-user-tasks-heading">Aufgaben der Organisation</h3>
          <div className="organization-user-views" role="group" aria-label="Aufgaben gruppieren">
            {([ ["day", "Tag"], ["person", "Person"], ["area", "Bereich"] ] as const).map(([key, label]) =>
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
          </div>
        </header>
        {absence ? <details><summary>Vollständige Aufgabenliste</summary>{allTasks}</details> : allTasks}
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
    </div>}
  </section>;
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00Z`));
}

function formatClock(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}