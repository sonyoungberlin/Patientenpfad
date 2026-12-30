"use client";

import { useEffect, useState } from "react";

type Person = {
  id: string;
  name: string;
  initials: string;
  color: string;
  archived_at: string | null;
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
    if (!window.confirm("Dienstplananbindung für diese Praxis trennen?")) return;
    setBusy(true);
    setMessage("");
    try {
      await readResponse(await fetch("/api/practice/google-calendar/connection", { method: "DELETE" }));
      await reloadSettings();
      setMessage("Dienstplananbindung getrennt.");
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
            <h2 id="google-calendar-connection-heading">Dienstplananbindung</h2>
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
              <p>Eine externe Anbindung ist derzeit nicht verfügbar. Die Planung kann weiterhin manuell im Office geführt werden. Zur Einrichtung wenden Sie sich an eine Person mit Zugriff auf die Organisationsgrundlagen.</p>
            )}
            {settings.connection && (
              <button type="button" onClick={disconnect} disabled={busy}>
                Verbindung trennen
              </button>
            )}
          </section>

          <section aria-labelledby="planning-people-heading">
            <h2 id="planning-people-heading">Personenzuordnung</h2>
            <p>Planpersonen, Bereiche und Aufgabenprofile werden zentral in den <a href="/practice/organization">Organisationsgrundlagen</a> verwaltet.</p>
            {settings.people.length === 0 && <p>Es sind noch keine Planpersonen angelegt. Die Übersicht kann manuell genutzt werden.</p>}
          </section>

          {settings.connection?.status === "CONNECTED" && (
            <section aria-labelledby="google-calendar-mapping-heading">
              <h2 id="google-calendar-mapping-heading">Google-Kalender und Personenzuordnung</h2>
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
                          {settings.people.filter((person) => !person.archived_at || person.id === calendar.personId).map((person) => (
                            <option key={person.id} value={person.id}>{person.name}{person.archived_at ? " (archiviert)" : ""}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={saveCalendars} disabled={busy}>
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