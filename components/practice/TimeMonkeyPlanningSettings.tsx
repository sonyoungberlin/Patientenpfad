"use client";

import { useEffect, useState } from "react";
import { getTodayDateInTimeZone, PLANNING_TIME_ZONE } from "@/lib/office/planning/dates";

const endpoint = "/api/practice/time-monkey/settings";
const formatInstant = new Intl.DateTimeFormat("de-DE", { timeZone: PLANNING_TIME_ZONE, dateStyle: "short", timeStyle: "short" });

type Employee = { id: string; prename: string; name: string; status: "active" | "inactive" };
type Settings = {
  configured: boolean;
  leading: boolean;
  verified: boolean;
  googleReady: boolean;
  people: { id: string; name: string; archived_at: string | null }[];
  mappings: { external_resource_id: string; person_id: string | null }[];
};
type Preview = { company: string; verified: boolean; warning?: string; shifts: { personId: string; startAt: string; endAt: string; availabilityUnclear?: boolean }[] };

async function request(payload?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(endpoint, payload ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  } : { cache: "no-store", signal });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error ?? "TimeMonkey-Einstellungen nicht verfügbar.");
  return result;
}

function mappingValues(settings: Settings) {
  return new Map(settings.mappings.map(({ external_resource_id, person_id }) => [external_resource_id, person_id ?? ""]));
}

export default function TimeMonkeyPlanningSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [employees, setEmployees] = useState<Employee[]>();
  const [mappings, setMappings] = useState(() => new Map<string, string>());
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [date, setDate] = useState(getTodayDateInTimeZone);
  const [days, setDays] = useState(7);
  const [preview, setPreview] = useState<Preview>();

  useEffect(() => {
    const controller = new AbortController();
    request(undefined, controller.signal).then((result: Settings) => {
      setSettings(result);
      setMappings(mappingValues(result));
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Laden fehlgeschlagen.");
    });
    return () => controller.abort();
  }, []);

  async function run(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    if (action === "verify") {
      setPreview(undefined);
      setSettings((current) => current && { ...current, verified: false });
    }
    try {
      const result = await request({ action, ...payload });
      if (action === "employees") {
        setEmployees(result.employees);
        return;
      }
      if (action === "verify") {
        setPreview(result);
      } else {
        setPreview(undefined);
      }
      if (action === "configure") {
        setEmployees(undefined);
        setNotice(`Zugang für ${result.company} gespeichert.`);
      }
      if (action === "mappings") setNotice("Zuordnungen gespeichert.");
      if (action === "activate") setNotice("TimeMonkey ist jetzt führend.");
      if (action === "restoreGoogle") setNotice("Google Kalender ist jetzt führend.");
      const current: Settings = await request();
      setSettings(current);
      setMappings(mappingValues(current));
      setDirty(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "TimeMonkey-Aktion fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  const availableIds = new Set(employees?.map(({ id }) => id));
  const missingIds = employees ? [...mappings].filter(([id, personId]) => personId && !availableIds.has(id)) : [];

  return (
    <section aria-labelledby="timemonkey-title">
      <h2 id="timemonkey-title">TimeMonkey</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!settings ? (!error && <p role="status">TimeMonkey-Einstellungen werden geladen …</p>) : (
        <>
          <p>{settings.leading ? "Führende Quelle" : settings.configured ? "Vorbereitet, nicht führend" : "Nicht eingerichtet"}</p>
          {!settings.leading && <form onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const apiKey = new FormData(form).get("apiKey");
            form.reset();
            void run("configure", { apiKey });
          }}>
            <label htmlFor="timemonkey-key">TimeMonkey-API-Key</label>{" "}
            <input id="timemonkey-key" name="apiKey" type="password" autoComplete="off" required maxLength={2048} disabled={busy} />{" "}
            <button type="submit" disabled={busy}>{settings.configured ? "Schlüssel ersetzen" : "Zugang hinterlegen"}</button>
          </form>}
          {settings.configured && (
            <>
              <h3>Mitarbeiterzuordnung</h3>
              <button type="button" disabled={busy || dirty} onClick={() => void run("employees")}>TimeMonkey-Mitarbeitende laden</button>
              {employees && <form onSubmit={(event) => {
                event.preventDefault();
                void run("mappings", { mappings: [...mappings].flatMap(([employeeId, personId]) => personId ? [{ employeeId, personId }] : []) });
              }}>
                {!employees.length && <p>Keine Mitarbeitenden gefunden.</p>}
                {employees.map((employee) => <p key={employee.id}>
                  <label>{employee.prename} {employee.name}{employee.status === "inactive" ? " (inaktiv)" : ""}{" "}
                    <select disabled={busy} value={mappings.get(employee.id) ?? ""} onChange={(event) => {
                      const personId = event.target.value;
                      setMappings((current) => new Map(current).set(employee.id, personId));
                      setDirty(true);
                    }}>
                      <option value="">Nicht zugeordnet</option>
                      {settings.people.filter((person) => !person.archived_at || mappings.get(employee.id) === person.id)
                        .map((person) => <option key={person.id} value={person.id}>{person.name}{person.archived_at ? " (archiviert)" : ""}</option>)}
                    </select>
                  </label>
                </p>)}
                {missingIds.map(([id, personId]) => <p key={id}>
                  Nicht mehr verfügbar: {settings.people.find((person) => person.id === personId)?.name ?? "Unbekannte Planperson"}{" "}
                  <button type="button" disabled={busy} onClick={() => {
                    setMappings((current) => new Map([...current].filter(([employeeId]) => employeeId !== id)));
                    setDirty(true);
                  }}>Zuordnung entfernen</button>
                </p>)}
                <button type="submit" disabled={busy || !dirty || missingIds.length > 0}>Zuordnungen speichern</button>
              </form>}
              <h3>Leseprüfung</h3>
              <form onSubmit={(event) => { event.preventDefault(); void run("verify", { date, days }); }}>
                <label>Startdatum{" "}<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required disabled={busy} /></label>{" "}
                <label>Zeitraum{" "}<select value={days} onChange={(event) => setDays(Number(event.target.value))} disabled={busy}>
                  <option value={1}>Ein Tag</option><option value={7}>Sieben Tage</option>
                </select></label>{" "}
                <button type="submit" disabled={busy || dirty || !settings.mappings.some(({ person_id }) => person_id)}>Dienstplan lesend prüfen</button>
              </form>
              {preview && <div>
                <p role="status">{preview.company}: {preview.verified ? "Leseprüfung erfolgreich." : "Keine belastbaren Arbeitsintervalle im Prüfzeitraum."} Nur gelieferte Schichten sind belegt.</p>
                {preview.warning && <p role="alert">{preview.warning}</p>}
                <ul>{preview.shifts.map((shift, index) => <li key={`${shift.personId}-${shift.startAt}-${index}`}>
                  {settings.people.find(({ id }) => id === shift.personId)?.name}: {formatInstant.format(new Date(shift.startAt))} bis {formatInstant.format(new Date(shift.endAt))}{shift.availabilityUnclear ? " (Verfügbarkeit unklar)" : ""}
                </li>)}</ul>
              </div>}
              {!settings.leading && <button type="button" disabled={busy || dirty || !settings.verified} onClick={() => {
                if (window.confirm("TimeMonkey jetzt als führende Dienstplanquelle aktivieren?")) void run("activate");
              }}>TimeMonkey als führende Quelle aktivieren</button>}
              {settings.leading && <button type="button" disabled={busy || !settings.googleReady} onClick={() => {
                if (window.confirm("Google Kalender wieder als führende Dienstplanquelle aktivieren?")) void run("restoreGoogle");
              }}>Google wieder als führende Quelle aktivieren</button>}
            </>
          )}
        </>
      )}
    </section>
  );
}