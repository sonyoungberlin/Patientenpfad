"use client";

import { useMemo, useState } from "react";
import { comparePlanningWorkload } from "@/lib/office/planning/workloadComparison";
import type { ImpactState, ImpactWorkInterval } from "@/lib/office/planning/impactAnalysis";
import type { OrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanSnapshot";
import type { PlanningDataResult } from "@/lib/office/planning/types";
import { measurePlanPhase, type PlanDiagnostic } from "@/lib/office/planning/organizationPlanDiagnostic";
import OrganizationPlanImpact from "./OrganizationPlanImpact";

const reasons = {
  no_baseline: "Für diesen Plan wurde noch keine geplante Arbeitszeit bestätigt.",
  historical: "Bei der älteren Bestätigung ist nicht festgehalten, für wen die Quelle vollständig abgefragt werden konnte. Ein sicherer Vergleich ist nicht möglich.",
  pending: "Der aktuelle Dienstplan liegt noch nicht vor.",
  not_connected: "Keine externe Dienstplanquelle verbunden. Der Organisationsplan kann weiterhin manuell bearbeitet und beurteilt werden.",
  authorization: "Die Dienstplanquelle muss erneut autorisiert werden.",
  error: "Der aktuelle Dienstplan konnte nicht abgerufen werden.",
  unknown: "Es lässt sich nicht ausreichend belegen, für wen die Quelle Auskunft gegeben hat.",
  source_changed: "Die Dienstplanquelle oder ihre Verbindung hat sich seit der Bestätigung geändert.",
  zone_changed: "Die Stände verwenden unterschiedliche Planungszeitzonen.",
  outside_period: "Die beiden Stände decken keinen gemeinsamen Teil des gespeicherten Planzeitraums ab.",
};

const limitations = {
  unmapped: "Kein Kalender bzw. keine Dienstplanressource zugeordnet",
  incomplete: "Abruf nicht vollständig",
  unknown: "Abdeckung nicht ausreichend belegt",
  assignment_changed: "Zuordnung zur Dienstplanquelle geändert",
  outside_period: "Kein gemeinsam belegter Zeitraum",
  partial_period: "Nur ein Teil des Planzeitraums ist vergleichbar",
};

export default function OrganizationPlanWorkloadComparison({ baseline, current, period, organization, diagnostic }: {
  baseline: OrganizationPlanWorkloadBaseline | null;
  current: PlanningDataResult | null;
  period: OrganizationPlanWorkloadBaseline["period"];
  organization: ImpactState;
  diagnostic?: PlanDiagnostic;
}) {
  const [open, setOpen] = useState(false);
  const frozen = open ? organization : null;
  const baselineCoverage = baseline?.baselineVersion === 2 ? baseline.coverage.people : undefined;
  const names = useMemo(() => {
    const items = new Map(current?.provider ? current.people.map(({ id, name }) => [id, name]) : []);
    for (const { personId, personName } of baseline?.intervals ?? []) items.set(personId, personName);
    for (const { id, name } of frozen?.people ?? []) items.set(id, name);
    for (const { personId } of baselineCoverage ?? []) {
      if (!items.has(personId)) items.set(personId, "Frühere Planperson");
    }
    return items;
  }, [current?.provider, current?.people, baseline?.intervals, baselineCoverage, frozen?.people]);
  const result = useMemo(() => frozen && measurePlanPhase(diagnostic, "workload_comparison", () => comparePlanningWorkload(baseline, current, period, [...names.keys()])),
    [frozen, baseline, current, period.startDate, period.endDate, period.timeZone, names]);
  const impactInput = useMemo(() => result?.work && frozen ? {
    ...period,
    before: { ...frozen, people: [...names].map(([id, name]) => ({ id, name })), work: result.work.before },
    after: { ...frozen, people: [...names].map(([id, name]) => ({ id, name })), work: result.work.after },
  } : null, [result?.work, frozen, period.startDate, period.endDate, period.timeZone, names]);
  const time = new Intl.DateTimeFormat("de-DE", { timeZone: period.timeZone, dateStyle: "short", timeStyle: "short" });
  const intervalOptions = { timeZone: period.timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" } as const;
  const intervalTime = new Intl.DateTimeFormat("de-DE", intervalOptions);
  const preciseTime = new Intl.DateTimeFormat("de-DE", { ...intervalOptions, second: "2-digit", fractionalSecondDigits: 3 });
  const format = (value?: string) => value && Number.isFinite(Date.parse(value)) ? time.format(new Date(value)) : "liegt nicht vor";
  const boundary = (value: string) => {
    const date = new Date(value);
    return (date.getTime() % 60_000 ? preciseTime : intervalTime).format(date);
  };
  const range = ({ startAt, endAt }: ImpactWorkInterval) => `${boundary(startAt)} bis ${boundary(endAt)}`;
  const list = (title: string, intervals: ImpactWorkInterval[]) => intervals.length > 0 && <details>
    <summary>{title} ({intervals.length})</summary>
    <ul>{intervals.map((interval) => <li key={`${interval.personId}:${interval.startAt}`}>
      <strong>{names.get(interval.personId)}</strong>: {range(interval)}
    </li>)}</ul>
  </details>;

  return <details className="organization-plan-function" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Externe Dienstplanabweichungen</summary>
    {result && frozen && <>
      <p>Vergleich für den gespeicherten Plan. Ungespeicherte Organisationsänderungen sind hier nicht enthalten.</p>
      <p>Geplante Arbeitszeit bestätigt: {format(baseline?.capturedAt)}. Aktueller Abruf: {format(current?.retrievedAt)}.</p>
      {result.reason && <p>{reasons[result.reason]}</p>}
      {list("Weggefallene geplante Arbeitszeit", result.removed)}
      {list("Hinzugekommene geplante Arbeitszeit", result.added)}
      {result.work && !result.removed.length && !result.added.length && <p>Keine Abweichungen in den vergleichbaren Arbeitszeiten.</p>}
      {result.work && <details><summary>Bestätigte und aktuell geplante Arbeitszeiten im vergleichbaren Zeitraum</summary>
        {list("Ursprünglich bestätigt", [...result.work.before.intervals]) || <p>Ursprünglich bestätigt: keine geplanten Intervalle.</p>}
        {list("Aktuell abgerufen", [...result.work.after.intervals]) || <p>Aktuell abgerufen: keine geplanten Intervalle.</p>}
      </details>}
      {result.people.length > 0 && <details><summary>Eingeschränkt oder nicht vergleichbar ({result.people.length})</summary>
        <ul>{result.people.map(({ personId, limitation, window }) => <li key={personId}>{names.get(personId)}: {limitations[limitation]}{window && ` (${range(window)})`}</li>)}</ul>
      </details>}
      {result.work && impactInput && <OrganizationPlanImpact title="Organisatorische Auswirkungen des Dienstplans" input={impactInput} diagnostic={diagnostic} />}
    </>}
  </details>;
}