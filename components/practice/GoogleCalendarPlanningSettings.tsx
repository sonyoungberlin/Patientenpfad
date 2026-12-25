"use client";

import { useEffect, useState, type FormEvent } from "react";

type Person = {
  id: string;
  name: string;
  initials: string;
  color: string;
  position: number;
};

type Calendar = {
  key: string;
  label: string;
  timeZone: string | null;
  personId: string;
};

type Settings = {
  configured: boolean;
  connection: null | {
    status: string;
    connectedAt: string;
    lastError: string | null;
  };
  people: Person[];
  calendars: Calendar[];
};

const OAUTH_ERRORS: Record<string, string> = {
  configuration: "Die serverseitige Google-Konfiguration ist unvollständig.",
  unavailable: "Die Autorisierung konnte nicht gestartet werden.",
  invalid_state: "Die Autorisierung ist abgelaufen oder nicht mehr gültig. Bitte erneut starten.",
  denied: "Die Google-Autorisierung wurde abgebrochen.",
  scope: "Google hat nicht alle erforderlichen Nur-Lese-Berechtigungen erteilt.",
  refresh_token: "Google hat kein erneuerbares Token geliefert. Bitte erneut autorisieren.",
  reauthorize: "Die Google-Autorisierung muss erneuert werden.",
  oauth: "Google konnte die Autorisierung nicht abschließen.",
};

export default function GoogleCalendarPlanningSettings({
  connected,
  errorCode,
}: {
  connected?: string;
  errorCode?: string;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [newPersonName, setNewPersonName] = useState("");
  const [message, setMessage] = useState(
    connected ? "Google Kalender wurde verbunden." : errorCode ? OAUTH_ERRORS[errorCode] ?? "Google-Autorisierung fehlgeschlagen." : "",
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/practice/google-calendar/settings", {
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(typeof payload?.error === "string" ? payload.error : "Einstellungen konnten nicht geladen werden.");
      }
      setSettings(payload as Settings);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setMessage(error instanceof Error ? error.message : "Einstellungen konnten nicht geladen werden.");
      }
    });
    return () => controller.abort();
  }, []);

  async function readResponse(response: Response): Promise<Record<string, unknown>> {
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || typeof payload !== "object" || payload === null || !("ok" in payload) || payload.ok !== true) {
      const error = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Änderung konnte nicht gespeichert werden.";
      throw new Error(error);
    }
    return payload as Record<string, unknown>;
  }

  async function reloadSettings() {
    const payload = await readResponse(await fetch("/api/practice/google-calendar/settings", { cache: "no-store" }));
    setSettings(payload as unknown as Settings);
  }

  async function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await readResponse(await fetch("/api/practice/google-calendar/people", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newPersonName }),
      }));
      setNewPersonName("");
      await reloadSettings();
      setMessage("Planperson angelegt.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Planperson konnte nicht angelegt werden.");
    } finally {
      setBusy(false);
    }
  }

  async function savePerson(person: Person) {
    setBusy(true);
    setMessage("");
    try {
      await readResponse(await fetch(`/api/practice/google-calendar/people/${encodeURIComponent(person.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: person.name, color: person.color, position: person.position }),
      }));
      await reloadSettings();
      setMessage("Planperson gespeichert.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Planperson konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePerson(person: Person) {
    setBusy(true);
    setMessage("");
    try {
      await readResponse(await fetch(`/api/practice/google-calendar/people/${encodeURIComponent(person.id)}`, {
        method: "DELETE",
      }));
      await reloadSettings();
      setMessage("Planperson gelöscht.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Planperson konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  }

  async function saveCalendars() {
    if (!settings) return;
    setBusy(true);
    setMessage("");
    try {
      await readResponse(await fetch("/api/practice/google-calendar/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          calendars: settings.calendars
            .filter((calendar) => calendar.personId)
            .map(({ key, personId }) => ({ calendarKey: key, personId })),
        }),
      }));
      await reloadSettings();
      setMessage("Kalenderzuordnung gespeichert.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Kalenderzuordnung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm("Google-Kalenderverbindung für diese Praxis trennen?")) return;
    setBusy(true);
    setMessage("");
    try {
      await readResponse(await fetch("/api/practice/google-calendar/connection", { method: "DELETE" }));
      await reloadSettings();
      setMessage("Google-Kalenderverbindung getrennt.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Verbindung konnte nicht getrennt werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="practice-google-calendar-settings">
      {message && <p role="status" className="text-muted">{message}</p>}
      {!settings ? (
        <p role="status">Kalendereinstellungen werden geladen …</p>
      ) : (
        <>
          <section aria-labelledby="google-calendar-connection-heading">
            <h2 id="google-calendar-connection-heading">Google-Verbindung</h2>
            <p>
              Status: {settings.connection?.status === "CONNECTED"
                ? "Verbunden"
                : settings.connection?.status === "REAUTH_REQUIRED"
                  ? "Erneute Autorisierung erforderlich"
                  : "Nicht verbunden"}
            </p>
            {settings.connection?.lastError && <p role="alert">{settings.connection.lastError}</p>}
            {settings.configured ? (
              <a className="button" href="/api/practice/google-calendar/oauth/start">
                {settings.connection ? "Google erneut autorisieren" : "Google Kalender verbinden"}
              </a>
            ) : (
              <p>Die erforderlichen Vercel-Umgebungsvariablen sind noch nicht eingerichtet.</p>
            )}
            {settings.connection && (
              <button type="button" onClick={disconnect} disabled={busy}>
                Verbindung trennen
              </button>
            )}
          </section>

          <section aria-labelledby="planning-people-heading">
            <h2 id="planning-people-heading">Planpersonen</h2>
            <form onSubmit={addPerson}>
              <label htmlFor="google-planning-person-name">Name</label>
              <input
                id="google-planning-person-name"
                value={newPersonName}
                maxLength={80}
                onChange={(event) => setNewPersonName(event.target.value)}
                required
              />
              <button type="submit" disabled={busy}>Person hinzufügen</button>
            </form>
            {settings.people.length > 0 && (
              <div className="practice-google-calendar-people">
                {settings.people.map((person) => (
                  <div className="practice-google-calendar-person" key={person.id}>
                    <label>
                      <span>Name</span>
                      <input
                        value={person.name}
                        maxLength={80}
                        onChange={(event) => setSettings({
                          ...settings,
                          people: settings.people.map((item) => item.id === person.id ? { ...item, name: event.target.value } : item),
                        })}
                      />
                    </label>
                    <label>
                      <span>Farbe</span>
                      <input
                        type="color"
                        value={person.color}
                        onChange={(event) => setSettings({
                          ...settings,
                          people: settings.people.map((item) => item.id === person.id ? { ...item, color: event.target.value } : item),
                        })}
                      />
                    </label>
                    <label>
                      <span>Reihenfolge</span>
                      <input
                        type="number"
                        min={0}
                        value={person.position}
                        onChange={(event) => setSettings({
                          ...settings,
                          people: settings.people.map((item) => item.id === person.id ? { ...item, position: Number(event.target.value) } : item),
                        })}
                      />
                    </label>
                    <button type="button" onClick={() => savePerson(person)} disabled={busy}>Speichern</button>
                    <button type="button" onClick={() => deletePerson(person)} disabled={busy}>Löschen</button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {settings.connection?.status === "CONNECTED" && (
            <section aria-labelledby="google-calendar-mapping-heading">
              <h2 id="google-calendar-mapping-heading">Kalender und Zuordnung</h2>
              {settings.calendars.length === 0 ? (
                <p>Für dieses Google-Konto wurden keine Kalender gefunden.</p>
              ) : (
                <>
                  <div className="practice-google-calendar-mappings">
                    {settings.calendars.map((calendar) => (
                      <label className="practice-google-calendar-mapping" key={calendar.key}>
                        <span>
                          <strong>{calendar.label}</strong>
                          <small>{calendar.timeZone ?? "Zeitzone nicht angegeben"}</small>
                        </span>
                        <select
                          aria-label={`Planperson für ${calendar.label}`}
                          value={calendar.personId}
                          onChange={(event) => setSettings({
                            ...settings,
                            calendars: settings.calendars.map((item) => item.key === calendar.key ? { ...item, personId: event.target.value } : item),
                          })}
                        >
                          <option value="">Nicht verwenden</option>
                          {settings.people.map((person) => (
                            <option key={person.id} value={person.id}>{person.name}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={saveCalendars} disabled={busy || settings.people.length === 0}>
                    Kalenderzuordnung speichern
                  </button>
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}