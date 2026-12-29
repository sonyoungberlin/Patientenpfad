import { useState } from "react";
import { addDays, dateTimeInTimeZone, formatPlanningDate } from "@/lib/office/planning/dates";
import type { ImpactFinding, ImpactWorkInterval } from "@/lib/office/planning/impactAnalysis";
import type { OrganizationPlanTaskProfile } from "@/lib/office/planning/organizationPlanSnapshot";
import { removePersonFromPeriod, variantLocalChoices } from "@/lib/office/planning/organizationPlanVariant";
import { contentKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";

type Person = { id: string; name: string };
export type VariantPerson = Person & { initials: string; color: string; areaIds: string[]; profile: OrganizationPlanTaskProfile };
type Props = {
  title: string; origin: string; source: string;
  period: { startDate: string; endDate: string; timeZone: string };
  sourceIntervals: readonly ImpactWorkInterval[]; intervals: readonly ImpactWorkInterval[];
  people: Person[]; temporaryPeople: VariantPerson[]; areas: Person[]; library: OrganizationLibraryItem[];
  profiles?: OrganizationPlanTaskProfile[];
  findings: ImpactFinding[];
  canSave: boolean; saving: boolean; savedMessage: string; error: string;
  onIntervals: (intervals: ImpactWorkInterval[]) => void; onPeople: (people: VariantPerson[]) => void;
  onReset: () => void; onEnd: () => void; onSave: () => void;
};

export default function OrganizationPlanVariantControls({ title, origin, source, period, sourceIntervals, intervals, people, temporaryPeople, areas, library, profiles, findings, canSave, saving, savedMessage, error, onIntervals, onPeople, onReset, onEnd, onSave }: Props) {
  const { startDate, endDate, timeZone } = period;
  const [edit, setEdit] = useState<{ index: number | null; personId: string; start: string; end: string; startAt: string; endAt: string } | null>(null);
  const [personName, setPersonName] = useState("");
  const [message, setMessage] = useState("");
  const [absencePersonId, setAbsencePersonId] = useState(people[0]?.id ?? "");
  const [absenceStartDate, setAbsenceStartDate] = useState(startDate);
  const [absenceEndDate, setAbsenceEndDate] = useState(endDate);
  const formatter = new Intl.DateTimeFormat("de-DE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" });
  const offsetFormatter = new Intl.DateTimeFormat("de-DE", { timeZone, hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" });
  const personLabel = (id: string) => people.find((person) => person.id === id)?.name ?? "Nicht auflösbare Planperson";
  const text = ({ personId, startAt, endAt }: ImpactWorkInterval) => `${personLabel(personId)}: ${formatter.format(new Date(startAt))} – ${formatter.format(new Date(endAt))}`;
  const sameInterval = (left: ImpactWorkInterval, right: ImpactWorkInterval) => left.personId === right.personId && left.startAt === right.startAt && left.endAt === right.endAt;
  const personImpacts = people.flatMap((person) => {
    const changed = sourceIntervals.some((entry) => entry.personId === person.id && !intervals.some((interval) => sameInterval(entry, interval))) ||
      intervals.some((entry) => entry.personId === person.id && !sourceIntervals.some((interval) => sameInterval(entry, interval)));
    const notices = [...new Set(findings.filter((entry) =>
      ["new", "changed", "closed", "movable"].includes(entry.change) &&
      (entry.people?.includes(person.name) || entry.previousPeople?.includes(person.name) || entry.title === `Arbeitszeitrahmen · ${person.name}`))
      .map((entry) => `${entry.title} · ${entry.reason}`))];
    return changed || notices.length ? [{ ...person, changed, notices }] : [];
  });
  const local = (instant: string) => { const value = dateTimeInTimeZone(instant, timeZone); return `${value.date}T${value.time}`; };
  const updatePerson = (next: VariantPerson) => onPeople(temporaryPeople.map((person) => person.id === next.id ? next : person));

  function groupedIntervals(entries: readonly ImpactWorkInterval[], editable: boolean) {
    const groups = new Map<string, Map<string, { interval: ImpactWorkInterval; index: number }[]>>();
    entries.forEach((interval, index) => {
      const date = dateTimeInTimeZone(interval.startAt, timeZone).date;
      const days = groups.get(interval.personId) ?? new Map();
      days.set(date, [...(days.get(date) ?? []), { interval, index }]);
      groups.set(interval.personId, days);
    });
    return [...groups].sort(([left], [right]) => personLabel(left).localeCompare(personLabel(right), "de")).map(([id, days]) =>
      <details key={id} open={editable || undefined}>
        <summary>{personLabel(id)}</summary>
        {[...days].sort(([left], [right]) => left.localeCompare(right)).map(([date, items]) => <section key={date}>
          <h5>{formatPlanningDate(date, { weekday: "long", day: "numeric", month: "long" })}</h5>
          <ul>{items.sort((left, right) => Date.parse(left.interval.startAt) - Date.parse(right.interval.startAt)).map(({ interval, index }) => <li key={index}>
            {offsetFormatter.format(new Date(interval.startAt))} – {local(interval.endAt).slice(0, 10) !== date ? `${formatPlanningDate(local(interval.endAt).slice(0, 10), { day: "numeric", month: "short" })}, ` : ""}{offsetFormatter.format(new Date(interval.endAt))}
            {editable && <> · {sourceIntervals.some((item) => sameInterval(item, interval)) ? "Ausgangsplanung" : "Planungsannahme"}{" "}
              <button type="button" aria-label={`Intervall bearbeiten: ${text(interval)}`} onClick={() => { setMessage(""); setEdit({ ...interval, index, start: local(interval.startAt), end: local(interval.endAt) }); }}>Bearbeiten</button>{" "}
              <button type="button" aria-label={`Intervall entfernen: ${text(interval)}`} onClick={() => { setEdit(null); setMessage(""); onIntervals(intervals.filter((_, position) => position !== index)); }}>Entfernen</button>
            </>}
          </li>)}</ul>
        </section>)}
      </details>);
  }

  function addPerson() {
    const name = personName.trim();
    if (!name) return;
    const id = `variant:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
    onPeople([...temporaryPeople, { id, name, initials: name.slice(0, 2), color: "#64748b", areaIds: [], profile: { personId: id, included: [], excluded: [] } }]);
    setPersonName("");
  }

  function saveInterval() {
    if (!edit) return;
    const options = (value: string, unchanged: string) => unchanged && value === local(unchanged) ? [unchanged] : variantLocalChoices(value, timeZone);
    const starts = options(edit.start, edit.startAt);
    const ends = options(edit.end, edit.endAt);
    const startAt = starts.length === 1 ? starts[0] : "";
    const endAt = ends.length === 1 ? ends[0] : "";
    const original = edit.index === null ? undefined : intervals[edit.index];
    if (!edit.personId || !startAt || !endAt || Date.parse(startAt) >= Date.parse(endAt) ||
      (startAt !== original?.startAt && (edit.start.slice(0, 10) < startDate || edit.start.slice(0, 10) > endDate)) ||
      (endAt !== original?.endAt && edit.end.slice(0, 10) > addDays(endDate, 1))) {
      setMessage("Bitte gültige, eindeutige Zeiten mit Beginn im Planzeitraum und Ende nach dem Beginn wählen.");
      return;
    }
    const interval = { personId: edit.personId, startAt, endAt };
    onIntervals(edit.index === null ? [...intervals, interval] : intervals.map((item, index) => index === edit.index ? interval : item));
    setEdit(null); setMessage("");
  }

  function profileChoice(person: VariantPerson, ref: OrganizationContentRef, value: string) {
    const without = (list: OrganizationContentRef[]) => list.filter((item) => contentKey(item) !== contentKey(ref));
    updatePerson({ ...person, profile: { personId: person.id,
      included: [...without(person.profile.included), ...(value === "included" ? [ref] : [])],
      excluded: [...without(person.profile.excluded), ...(value === "excluded" ? [ref] : [])],
    } });
  }

  return <section className="organization-plan-baseline" aria-label="Temporäre Planungsvariante">
    <h3>Temporäre Planungsvariante</h3>
    <p><strong>Ausgangsplanung:</strong> {title} · {origin} · {startDate} bis {endDate} ({timeZone})</p>
    <p><strong>Arbeitszeitstand:</strong> {source}. Bei fehlenden Quelldaten bleibt Arbeitszeit unbekannt. Ergänzte, geänderte oder entfernte Zeiten gelten nur als Planungsannahmen.</p>
    <div className="organization-plan-actions"><button type="button" onClick={onReset} disabled={saving}>Variante zurücksetzen</button>{canSave && <button type="button" onClick={onSave} disabled={saving}>{saving ? "Wird gespeichert …" : "Variante separat speichern"}</button>}<button type="button" onClick={onEnd} disabled={saving}>Variante beenden</button></div>
    <p role="status">{savedMessage || "Noch nicht separat gespeichert."}</p>
    {error && <p className="organization-plan-warning" role="alert">{error}</p>}
    <details><summary>Arbeitsintervalle der Ausgangsplanung ({sourceIntervals.length})</summary>
      {sourceIntervals.length > 0 ? groupedIntervals(sourceIntervals, false) : <p>Keine belegten Intervalle.</p>}
    </details>

    <h4>Geplante Arbeitszeit verändern</h4>
    {personImpacts.length > 0 && <section aria-label="Auswirkungen je Person">{personImpacts.map(({ id, name, changed, notices }) => <div key={id}>
      <strong>{name}</strong>{changed && <span> · Geplante Arbeitszeit geändert</span>}
      {notices.length > 0 && <ul>{notices.slice(0, 3).map((notice) => <li key={notice}>{notice}</li>)}</ul>}
      {notices.length > 3 && <details><summary>Weitere Auswirkungen ({notices.length - 3})</summary><ul>
        {notices.slice(3).map((notice) => <li key={notice}>{notice}</li>)}
      </ul></details>}
    </div>)}</section>}
    {intervals.length ? groupedIntervals(intervals, true) : <p>Keine Arbeitsintervalle eingeplant.</p>}
    <button type="button" disabled={!people.length} onClick={() => { setMessage(""); setEdit({ index: null, personId: people[0]?.id ?? "", start: `${startDate}T08:00`, end: `${startDate}T12:00`, startAt: "", endAt: "" }); }}>Arbeitsintervall hinzufügen</button>
    <fieldset className="organization-plan-group">
      <legend>Abwesenheit als Planungsannahme</legend>
      <label>Person <select value={absencePersonId} onChange={(event) => setAbsencePersonId(event.target.value)}>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
      <div className="organization-plan-fields">
        <label>Von <input type="date" min={startDate} max={endDate} value={absenceStartDate} onChange={(event) => setAbsenceStartDate(event.target.value)} /></label>
        <label>Bis <input type="date" min={startDate} max={endDate} value={absenceEndDate} onChange={(event) => setAbsenceEndDate(event.target.value)} /></label>
      </div>
      <button type="button" disabled={!absencePersonId || absenceStartDate < startDate || absenceEndDate > endDate || absenceEndDate < absenceStartDate}
        onClick={() => onIntervals(removePersonFromPeriod(intervals, absencePersonId, absenceStartDate, absenceEndDate, timeZone))}>Person im Zeitraum nicht einplanen</button>
    </fieldset>
    {edit && <fieldset className="organization-plan-group"><legend>Arbeitsintervall der Variante</legend>
      <label>Person <select value={edit.personId} onChange={(event) => setEdit({ ...edit, personId: event.target.value })}>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
      <div className="organization-plan-fields">{(["start", "end"] as const).map((edge) => {
        const label = edge === "start" ? "Arbeitsbeginn" : "Arbeitsende";
        const instantKey = edge === "start" ? "startAt" : "endAt";
        const choices = variantLocalChoices(edit[edge], timeZone);
        return <div key={edge}><label>{label}<input type="datetime-local" value={edit[edge]} onChange={(event) => setEdit({ ...edit, [edge]: event.target.value, [instantKey]: "" })} /></label>
          {choices.length > 1 && <label>{label}: Uhrzeitvorkommen<select value={edit[instantKey]} onChange={(event) => setEdit({ ...edit, [instantKey]: event.target.value })}>
            <option value="">Bitte auswählen</option>{choices.map((choice) => <option key={choice} value={choice}>{offsetFormatter.format(new Date(choice))}</option>)}
          </select></label>}
        </div>;
      })}</div>
      {message && <p role="alert">{message}</p>}
      <button type="button" onClick={saveInterval}>Intervall übernehmen</button>{" "}<button type="button" onClick={() => setEdit(null)}>Abbrechen</button>
    </fieldset>}

    <h4>Zusätzliche Person ausprobieren</h4>
    <label>Bezeichnung <input value={personName} maxLength={100} onChange={(event) => setPersonName(event.target.value)} /></label>{" "}
    <button type="button" disabled={!personName.trim()} onClick={addPerson}>Person zur Variante hinzufügen</button>
    {temporaryPeople.map((person) => <details key={person.id} open><summary>{person.name} · hypothetisch</summary>
      <fieldset className="organization-plan-checks"><legend>Berufs- und Funktionsbereiche</legend>{areas.map((area) => <label key={area.id}>
        <input type="checkbox" checked={person.areaIds.includes(area.id)} onChange={() => updatePerson({ ...person, areaIds: person.areaIds.includes(area.id) ? person.areaIds.filter((id) => id !== area.id) : [...person.areaIds, area.id] })} />{area.name}</label>)}</fieldset>
      <fieldset className="organization-plan-checks"><legend>Individuelles Aufgabenprofil</legend>
        {!!profiles?.length && <label>Vorhandenes Profil als Grundlage übernehmen <select value="" onChange={(event) => {
          const profile = profiles.find(({ personId }) => personId === event.target.value);
          if (profile) updatePerson({ ...person, profile: { ...profile, personId: person.id } });
        }}><option value="">Profil auswählen</option>{profiles.map(({ personId }) => <option key={personId} value={personId}>{personLabel(personId)}</option>)}</select></label>}
        {library.filter((item) => !item.standardEntryId && (item.selectable || person.profile.included.some((ref) => contentKey(ref) === contentKey(item)) || person.profile.excluded.some((ref) => contentKey(ref) === contentKey(item)))).map(({ kind, id, title: itemTitle }) => {
          const ref = { kind, id };
          return <label key={contentKey(ref)}>{itemTitle} <select value={person.profile.excluded.some((entry) => contentKey(entry) === contentKey(ref)) ? "excluded" : person.profile.included.some((entry) => contentKey(entry) === contentKey(ref)) ? "included" : "unknown"}
            onChange={(event) => profileChoice(person, ref, event.target.value)}><option value="unknown">Nicht festgelegt</option><option value="included">Geeignet</option><option value="excluded">Ausgeschlossen</option></select></label>;
        })}
      </fieldset>
    </details>)}
  </section>;
}