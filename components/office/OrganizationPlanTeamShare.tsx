"use client";

import Link from "next/link";
import { useState } from "react";
import type { OrganizationPlanTeamTask, OrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";

export default function OrganizationPlanTeamShare({ view }: { view: OrganizationPlanTeamView }) {
  const [copyStatus, setCopyStatus] = useState("");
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
      <button type="button" onClick={copyLink}>Link kopieren</button>
      <button type="button" onClick={() => window.print()}>Drucken / PDF</button>
    </div>
    <header className="organization-team-heading">
      <div>
        <p className="organization-team-eyebrow">Praxisinterner Teamplan · Version {view.version}</p>
        <h1>{view.title}</h1>
      </div>
      <dl className="organization-team-period">
        <div><dt>Gültig von</dt><dd>{formatDate(view.startDate)}</dd></div>
        <div><dt>Gültig bis</dt><dd>{formatDate(view.endDate)}</dd></div>
        <div><dt>Gespeichert</dt><dd>{formatDate(view.savedDate)}</dd></div>
      </dl>
    </header>
    <p className="organization-team-readonly">Nur lesender Praxiszugriff. Angezeigt wird der zuletzt gespeicherte operative Stand, nicht ein persönlicher Entwurf.</p>
    {copyStatus && <p className="organization-team-copy-status" role="status">{copyStatus}</p>}

    <section className="organization-team-section" aria-labelledby="organization-team-members-heading">
      <h2 id="organization-team-members-heading">Zuständigkeiten und Aufgaben</h2>
      {view.unassigned.some((task) => !task.possible) && <section className="organization-team-unassigned">
        <TaskList heading="Noch ohne Zuständigkeit" tasks={view.unassigned.filter((task) => !task.possible)} />
      </section>}
      {view.unassigned.some((task) => task.possible) && <TaskList heading="Mögliche Aufgaben ohne Zuständigkeit" tasks={view.unassigned.filter((task) => task.possible)} />}
      {view.members.length ? [...view.members].sort((left, right) => Math.min(...left.tasks.map(priority)) - Math.min(...right.tasks.map(priority)))
        .map((member) => <section className="organization-team-member" key={member.id}>
          <h3>{member.name}</h3>
          <TaskList heading="Reguläre Aufgaben" tasks={member.regularTasks} />
          <TaskList heading={`Zusätzliche Aufgaben – ${view.title}`} tasks={member.additionalTasks} />
          {member.tasks.some((task) => task.possible) && <TaskList heading="Mögliche Aufgaben · nicht eingeplant" tasks={member.tasks.filter((task) => task.possible)} />}
        </section>) : <p>Für diesen Zeitraum sind keine Teamzuständigkeiten eingetragen.</p>}
    </section>

    <section className={`organization-team-section${view.alternatives.length ? "" : " organization-team-empty-print"}`} aria-labelledby="organization-team-alternatives-heading">
      <h2 id="organization-team-alternatives-heading">Aktivierte Ausfallantworten, Alternativlösungen und Bereichsschließungen</h2>
      {view.alternatives.length ? <ul className="organization-team-alternatives">{view.alternatives.map((alternative) => <li key={alternative.id}>
        <div><strong>{alternative.title}</strong><span>{alternative.status}</span></div>
        <p>Für: {alternative.target}{alternative.groupName ? ` · Alternative Gruppe: ${alternative.groupName}` : ""}{alternative.areaName ? ` · Alternativer Bereich: ${alternative.areaName}` : ""}</p>
        {alternative.closure && <p>Bereichsschließung: {alternative.closure}</p>}
        {alternative.note && <p>{alternative.note}</p>}
      </li>)}</ul> : <p>Keine übernommene Alternativlösung oder Bereichsschließung gespeichert.</p>}
    </section>

    <section className={`organization-team-section${view.openQuestions.length ? "" : " organization-team-empty-print"}`} aria-labelledby="organization-team-questions-heading">
      <h2 id="organization-team-questions-heading">Offene organisatorische Fragen</h2>
      {view.openQuestions.length ? <ul>{view.openQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
        : <p>Aus dem gespeicherten Stand sind keine offenen organisatorischen Fragen abgeleitet.</p>}
    </section>
    <footer className="organization-team-footer">Version {view.version} · Gespeichert am {formatDate(view.savedDate)} · Nur für angemeldete Mitglieder dieser Praxis</footer>
  </main>;
}

function TaskList({ heading, tasks }: { heading: string; tasks: OrganizationPlanTeamTask[] }) {
  const groups = new Map<string, OrganizationPlanTeamTask[]>();
  for (const task of [...tasks].sort((left, right) => priority(left) - priority(right) || left.date.localeCompare(right.date) || left.time.localeCompare(right.time))) {
    const key = String(task.displayGroup ?? task.id);
    const entries = groups.get(key) ?? [];
    entries.push(task);
    groups.set(key, entries);
  }
  const days = new Map<string, [string, OrganizationPlanTeamTask[]][]>();
  for (const entry of groups) {
    const date = entry[1][0].date;
    days.set(date, [...days.get(date) ?? [], entry]);
  }
  return <table className="organization-team-tasks"><thead><tr><th scope="col"><h4>{heading}</h4></th></tr></thead>
    <tbody>{groups.size ? [...days].sort(([left], [right]) => left.localeCompare(right)).flatMap(([date, dateGroups]) => [
      <tr key={`${date}:heading`}><th scope="row">{formatDate(date)}</th></tr>,
      ...dateGroups.map(([key, entries]) => <tr key={key}><td>
    <div className="organization-team-task-title">
      {entries[0].processHref ? <a href={entries[0].processHref}>{entries[0].title}</a> : <strong>{entries[0].title}</strong>}
    </div>
    {entries.map((task) => <div className="organization-team-task-title organization-team-occurrence" key={task.id}>
      {task.time && <span>{task.time}</span>}
      {!task.assignedTo.length && <span className="organization-team-change organization-team-change-open">Offen</span>}
      {task.appliedAbsenceResponse && <span className="organization-team-change organization-team-change-changed">
        {task.appliedAbsenceResponse.outcome === "omit" ? "Entfall aktiviert"
          : task.appliedAbsenceResponse.outcome === "restrict" ? "Versorgung eingeschränkt"
            : "Alternative aktiviert"}
      </span>}
      {task.appliedAbsenceResponse?.note && <small>{task.appliedAbsenceResponse.note}</small>}
      {task.coverageNote && <span className="organization-team-change organization-team-change-open">{task.coverageNote}</span>}
      {!task.possible && task.change !== "unchanged" && <span className={`organization-team-change organization-team-change-${task.change}`}>
        {task.replacement ? "Ersatz" : task.change === "additional" ? "Zusätzlich" : task.change === "changed" ? "Geändert" : "Vergleich offen"}
      </span>}
      {task.sourceAssignees.length > 0 && task.change === "changed" && <small>Vorher: {task.sourceAssignees.join(", ")}</small>}
    </div>)}
  </td></tr>)]) : <tr><td>Keine Aufgaben in diesem Abschnitt.</td></tr>}</tbody></table>;
}

function priority(task: OrganizationPlanTeamTask): number {
  return !task.assignedTo.length || task.coverageNote ? 0 : task.change === "changed" || task.change === "additional" ? 1 : 2;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
}