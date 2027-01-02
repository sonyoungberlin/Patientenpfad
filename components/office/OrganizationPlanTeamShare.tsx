"use client";

import Link from "next/link";
import { useState } from "react";
import { addDays, formatPlanningDate } from "@/lib/office/planning/dates";
import type { OrganizationPlanTeamTask, OrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";

const shortDate = (date: string) => formatPlanningDate(date, { weekday: "short", day: "2-digit", month: "2-digit" });
const longDate = (date: string) => formatPlanningDate(date, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });

function bundle<Row extends { date: string }>(rows: Row[], keyFor: (row: Row) => string) {
  const grouped = new Map<string, { key: string; row: Row; days: Set<string> }>();
  for (const row of rows) {
    const key = keyFor(row);
    const group = grouped.get(key) ?? { key, row, days: new Set<string>() };
    group.days.add(row.date);
    grouped.set(key, group);
  }
  return [...grouped.values()];
}

export default function OrganizationPlanTeamShare({ view }: { view: OrganizationPlanTeamView }) {
  const [copyStatus, setCopyStatus] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [printDetails, setPrintDetails] = useState(false);
  const days: string[] = [];
  for (let date = view.startDate; date <= view.endDate && days.length < 7; date = addDays(date, 1)) days.push(date);
  const byDay = <Row extends { date: string },>(rows: Row[]) => rows.filter(({ date }) => !selectedDate || date === selectedDate);
  const staffing = bundle(byDay(view.staffing), (row) => JSON.stringify([row.functionName, row.person, row.time]));
  const gaps = bundle(byDay(view.gaps), (row) => JSON.stringify([row.functionName, row.time, row.missing, row.unconfirmed]));
  const unprovenWork = bundle(view.unprovenWork.filter(({ date }) => !date || !selectedDate || date === selectedDate),
    ({ person, time }) => JSON.stringify([person, time]));
  const unresolved = byDay(view.unassigned.filter((task) => !task.possible));
  const conditional = byDay([...new Map([...view.unassigned, ...view.members.flatMap(({ tasks }) => tasks)]
    .filter(({ possible }) => possible).map((task) => [task.id, task])).values()]);
  const members = view.members.map((member) => ({ ...member,
    regular: byDay(member.regularTasks.filter((task) => task.change !== "changed" && !task.appliedAbsenceResponse)),
    changes: byDay([...member.additionalTasks, ...member.regularTasks.filter((task) => task.change === "changed" || task.appliedAbsenceResponse)]),
  }));
  const changes = members.filter(({ changes }) => changes.length);
  const regular = members.filter(({ regular }) => regular.length);
  const multiDay = days.length > 1 && !selectedDate;
  const selectedPeriod = selectedDate || view.startDate;
  const sharePath = `/office/organization-plans/${encodeURIComponent(view.id)}/team`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(sharePath, window.location.origin).toString());
      setCopyStatus("Praxisinterner Link kopiert.");
    } catch {
      setCopyStatus("Kopieren nicht möglich. Den Link aus der Adresszeile verwenden.");
    }
  }

  return <main className="organization-team-print-page">
    <div className="organization-team-actions" aria-label="Teamplan-Aktionen">
      <Link href="/office/planning">Zur Dienstplanung</Link>
      {days.length > 1 && <label>Zeitraum <select value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)}>
        <option value="">Wochenübersicht</option>
        {days.map((date) => <option value={date} key={date}>{longDate(date)}</option>)}
      </select></label>}
      {conditional.length > 0 && <label><input type="checkbox" checked={printDetails} onChange={(event) => setPrintDetails(event.target.checked)} /> Detailanhang drucken</label>}
      <button type="button" onClick={copyLink}>Link kopieren</button>
      <button type="button" onClick={() => window.print()}>Drucken / PDF</button>
    </div>
    <header className="organization-team-heading">
      <div>
        <p className="organization-team-eyebrow">{multiDay ? "Wochenübersicht" : "Tagesübersicht"} · Version {view.version}</p>
        <h1>{view.title}</h1>
      </div>
      <div className="organization-team-period">
        <strong>{longDate(selectedPeriod)}{multiDay && ` bis ${longDate(view.endDate)}`}</strong>
        <small>Gespeichert {longDate(view.savedDate)}</small>
      </div>
    </header>
    {copyStatus && <p className="organization-team-copy-status" role="status">{copyStatus}</p>}
    {gaps.length > 0 && <section className="organization-team-section organization-team-gaps" aria-label="Offene Besetzungslücken">
      <h2>Offene Besetzungslücken</h2>
      <table className="organization-team-tasks"><thead><tr>{multiDay && <th>Tag</th>}<th>Funktion</th><th>Uhrzeit</th><th>Sollplätze</th></tr></thead>
        <tbody>{gaps.map(({ key, row, days }) => <tr key={key}>
          {multiDay && <td>{dateList(days)}</td>}<th scope="row">{row.functionName}</th><td>{row.time}</td>
          <td>{[row.missing ? `${row.missing} offen` : null, row.unconfirmed ? `${row.unconfirmed} nicht bestätigt` : null].filter(Boolean).join(" · ")}</td>
        </tr>)}</tbody>
      </table>
    </section>}
    <p className="organization-team-duty"><strong>Dienstplanstand:</strong> {view.dutyStatus}</p>
    {unprovenWork.length > 0 && <section className="organization-team-section" aria-label="Arbeitszeitnachweis fehlt">
      <h2>Arbeitszeitnachweis fehlt</h2>
      <ul className="organization-team-alternatives">{unprovenWork.map(({ key, row, days }) => <li key={key}>
        <strong>{row.person}</strong> · {multiDay && row.date && `${dateList(days)} · `}{row.time}
      </li>)}</ul>
    </section>}
    {staffing.length > 0 && <section className="organization-team-section" aria-label="Funktionsbesetzung">
      <h2>Funktionsbesetzung</h2>
      <table className="organization-team-tasks"><thead><tr>{multiDay && <th>Tag</th>}<th>Funktion</th><th className="organization-team-person">Person</th><th>Uhrzeit</th></tr></thead>
        <tbody>{staffing.map(({ key, row, days }) => <tr key={key}>
          {multiDay && <td>{dateList(days)}</td>}<th scope="row">{row.functionName}</th><td className="organization-team-person">{row.person}</td><td>{row.time}</td>
        </tr>)}</tbody>
      </table>
    </section>}
    {unresolved.length > 0 && <section className="organization-team-section organization-team-unassigned">
      <TaskTable heading="Noch ohne Zuständigkeit" members={[{ id: "open", name: "", tasks: unresolved }]} multiDay={multiDay} detailed />
    </section>}
    {changes.length > 0 && <section className="organization-team-section organization-team-changes">
      <ChangeTable heading={`Zusätzliche Aufgaben – ${view.title} · Änderungen`} members={changes} multiDay={multiDay} />
    </section>}
    {regular.length > 0 && <section className="organization-team-section">
      <TaskTable heading="Reguläre Aufgaben" members={regular.map((member) => ({ ...member, tasks: member.regular }))} multiDay={multiDay} />
    </section>}
    {view.alternatives.length > 0 && <section className="organization-team-section">
      <h2>Ausfallantworten und Alternativlösungen</h2>
      <ul className="organization-team-alternatives">{view.alternatives.map((alternative) => <li key={alternative.id}>
        <strong>{alternative.title}</strong> · {alternative.status} · Für: {alternative.target}
        {alternative.groupName && ` · Alternative Gruppe: ${alternative.groupName}`}
        {alternative.areaName && ` · Alternativer Bereich: ${alternative.areaName}`}
        {alternative.closure && ` · Bereichsschließung: ${alternative.closure}`}
        {alternative.note && ` · ${alternative.note}`}
      </li>)}</ul>
    </section>}
    {view.openQuestions.length > 0 && <section className="organization-team-section">
      <h2>Offene organisatorische Fragen</h2>
      <ul className="organization-team-alternatives">{view.openQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
    </section>}
    {conditional.length > 0 && <details className="organization-team-section organization-team-screen-details">
      <summary>Bedingte Kettenschritte ({conditional.length})</summary>
      <TaskTable heading="Mögliche Aufgaben · nicht eingeplant" members={[{ id: "conditional", name: "", tasks: conditional }]} multiDay={multiDay} detailed />
    </details>}
    {conditional.length > 0 && printDetails && <section className="organization-team-section organization-team-appendix">
      <TaskTable heading="Detailanhang: Bedingte Kettenschritte" members={[{ id: "conditional", name: "", tasks: conditional }]} multiDay={multiDay} detailed />
    </section>}
  </main>;
}

function dateList(days: Set<string>) {
  const runs: string[][] = [];
  for (const date of [...days].sort()) {
    const last = runs.at(-1);
    if (last && addDays(last.at(-1)!, 1) === date) last.push(date);
    else runs.push([date]);
  }
  return runs.map((run) => run.length >= 3 ? `${shortDate(run[0])}–${shortDate(run.at(-1)!)}` : run.map(shortDate).join(", ")).join(", ");
}

function changeNotes(task: OrganizationPlanTeamTask) {
  const response = task.appliedAbsenceResponse;
  const outcome = response?.outcome === "omit" ? "Entfall aktiviert" : response?.outcome === "restrict" ? "Versorgung eingeschränkt" : "Alternative aktiviert";
  return [task.replacement ? "Ersatz" : task.change === "changed" ? "Geändert" : task.change === "additional" ? "Zusätzlich" : "",
    task.change === "changed" && task.sourceAssignees.length ? `Vorher: ${[...task.sourceAssignees].sort().join(", ")}` : "",
    response ? `${outcome}${response.note ? `: ${response.note}` : ""}` : "", task.coverageNote ?? ""].filter(Boolean);
}

function ChangeTable({ heading, members, multiDay }: { heading: string;
  members: { id: string; name: string; changes: OrganizationPlanTeamTask[] }[]; multiDay: boolean }) {
  return <table className="organization-team-tasks organization-team-packages"><thead><tr><th colSpan={3}><h2>{heading}</h2></th></tr>
    <tr><th scope="col" className="organization-team-person">Person</th><th scope="col">Zeitraum</th><th scope="col">Aufgaben und Hinweise</th></tr></thead>
    <tbody>{members.flatMap((member) => {
      const byOccurrence = new Map<string, { date: string; time: string; notes: string[]; tasks: OrganizationPlanTeamTask[] }>();
      for (const task of member.changes) {
        const notes = changeNotes(task);
        const key = JSON.stringify([task.date, task.time, notes]);
        const entry = byOccurrence.get(key) ?? { date: task.date, time: task.time, notes, tasks: [] };
        entry.tasks.push(task);
        byOccurrence.set(key, entry);
      }
      return bundle([...byOccurrence.values()].map((entry) => ({ ...entry, tasks: [...new Map(entry.tasks.map((task) =>
        [JSON.stringify([task.packageName, task.title, task.processHref]), task])).entries()].sort(([left], [right]) => left.localeCompare(right, "de")) })),
      ({ time, notes, tasks }) => JSON.stringify([time, notes, tasks.map(([key]) => key)])).map(({ key, row, days }) =>
        <tr key={JSON.stringify([member.id, key])}><th scope="row" className="organization-team-person">{member.name}</th>
          <td>{[multiDay ? dateList(days) : "", row.time].filter(Boolean).join(" · ") || "Ohne feste Uhrzeit"}</td>
          <td><div>{row.tasks.map(([taskKey, task]) => <span className="organization-team-occurrence" key={taskKey}>
            {task.processHref ? <a href={task.processHref}>{task.title}</a> : <strong>{task.title}</strong>} <small>({task.packageName})</small>
          </span>)}</div>{row.notes.length > 0 && <div className="organization-team-change">{row.notes.join(" · ")}</div>}</td>
        </tr>);
    })}</tbody>
  </table>;
}

function TaskTable({ heading, members, multiDay, detailed = false }: { heading: string;
  members: { id: string; name: string; tasks: OrganizationPlanTeamTask[] }[]; multiDay: boolean; detailed?: boolean }) {
  const showPerson = members.some(({ name }) => name);
  return <table className="organization-team-tasks organization-team-packages"><thead><tr>
    <th colSpan={showPerson ? 3 : 2}><h2>{heading}</h2></th>
  </tr><tr>{showPerson && <th scope="col" className="organization-team-person">Person</th>}<th scope="col">Paket</th><th scope="col">Aufgaben und Zeiten</th></tr></thead>
    <tbody>{members.flatMap((member) => {
      const packages = new Map<string, OrganizationPlanTeamTask[]>();
      for (const task of member.tasks) {
        const tasks = packages.get(task.packageName) ?? [];
        tasks.push(task);
        packages.set(task.packageName, tasks);
      }
      return [...packages].map(([name, tasks]) => {
        const entries = new Map<string, OrganizationPlanTeamTask[]>();
        for (const task of tasks) {
          const key = JSON.stringify([task.chainTitle, detailed || !task.chainTitle ? task.title : null,
            detailed || !task.chainTitle ? task.processHref : null, task.change, task.replacement, task.coverageNote, task.appliedAbsenceResponse,
            detailed ? task.sourceAssignees : []]);
          const occurrences = entries.get(key) ?? [];
          occurrences.push(task);
          entries.set(key, occurrences);
        }
        const packageDays = new Set(tasks.map(({ date }) => date));
        const commonDays = multiDay && [...entries.values()].every((occurrences) => new Set(occurrences.map(({ date }) => date)).size === packageDays.size &&
          bundle(occurrences, ({ time }) => time).length === 1);
        return <tr key={JSON.stringify([member.id, name])}>{showPerson && <th scope="row" className="organization-team-person">{member.name}</th>}<td>{name}
          {commonDays && <small className="organization-team-package-days">{dateList(packageDays)}</small>}</td><td>
          {[...entries].map(([key, occurrences]) => {
            const task = occurrences[0];
            const timeGroups = bundle([...occurrences].sort((left, right) => left.date.localeCompare(right.date) || left.time.localeCompare(right.time)), ({ time }) => time);
            const labels = timeGroups.map(({ row, days }) => [multiDay && !commonDays ? dateList(days) : "", row.time].filter(Boolean).join(" ")).filter(Boolean);
            return <span className="organization-team-occurrence" key={key}>
              {!detailed && task.chainTitle ? task.chainTitle : task.processHref ? <a href={task.processHref}>{task.title}</a> : <strong>{task.title}</strong>}
              {labels.length > 0 && <small> ({labels.join("; ")})</small>}
              {!task.assignedTo.length && !task.possible && <span className="organization-team-change"> · Offen</span>}
              {task.possible && task.assignedTo.length > 0 && <small> · {task.assignedTo.join(", ")}</small>}
              {detailed && !task.possible && (task.change === "changed" || task.change === "additional") && <span className="organization-team-change">
                {task.replacement ? " · Ersatz" : task.change === "changed" ? " · Geändert" : " · Zusätzlich"}
              </span>}
              {task.change === "changed" && task.sourceAssignees.length > 0 && <small> · Vorher: {task.sourceAssignees.join(", ")}</small>}
              {task.appliedAbsenceResponse && <strong> · {task.appliedAbsenceResponse.outcome === "omit" ? "Entfall aktiviert"
                : task.appliedAbsenceResponse.outcome === "restrict" ? "Versorgung eingeschränkt" : "Alternative aktiviert"}{task.appliedAbsenceResponse.note && `: ${task.appliedAbsenceResponse.note}`}</strong>}
              {task.coverageNote && <small> · {task.coverageNote}</small>}
            </span>;
          })}
        </td></tr>;
      });
    })}</tbody>
  </table>;
}