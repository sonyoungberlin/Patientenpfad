# Google-Kalender für die Schichtübersicht

## Redirect-URI

Die in Google Cloud und in der Vercel Production Environment exakt einzutragende Redirect-URI lautet:

```text
https://patientenpfad.teamwork.contact/api/practice/google-calendar/oauth/callback
```

Der OAuth-Flow ist an den angemeldeten Account und dessen aktuelle Praxis gebunden. Der kurzlebige State wird gehasht gespeichert und einmalig eingelöst; der PKCE-Verifier und das Refresh-Token werden mit AES-256-GCM verschlüsselt.

## Vercel-Variablen

Nur in der Vercel-Production Environment eintragen, solange Production die gemeinsame Datenbank verwendet:

| Variable | Inhalt |
| --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | OAuth-Client-ID des Google-Webclients |
| `GOOGLE_OAUTH_CLIENT_SECRET` | OAuth-Client-Secret; als vertrauliche Variable speichern |
| `GOOGLE_OAUTH_REDIRECT_URI` | Die oben angegebene vollständige Redirect-URI |
| `GOOGLE_OAUTH_ENCRYPTION_KEY` | Kanonisches Standard-Base64 einer kryptografisch zufälligen 32-Byte-Folge für Google-Tokens, PKCE-Verifier und kurzlebige Kalenderauswahl-Handles |

Der dekodierte Schlüssel muss exakt 32 Bytes lang sein. Der Umgebungsvariablenwert ist kanonisches Standard-Base64 mit exakt 44 ASCII-Zeichen und einem abschließenden `=`. Base64url, zusätzliche Leerzeichen oder Zeilenumbrüche innerhalb des Werts sind nicht zulässig. Der folgende Node.js-Befehl erzeugt den Wert in einer nur für den aktuellen Benutzer lesbaren Datei im Home-Verzeichnis, bricht ab, falls diese Datei bereits existiert, und gibt den Schlüssel nicht aus:

```sh
node -e "const fs=require('node:fs');const path=require('node:path').join(require('node:os').homedir(),'.patientenpfad-google-oauth-key');fs.writeFileSync(path,require('node:crypto').randomBytes(32).toString('base64')+'\\n',{flag:'wx',mode:0o600})"
```

Den Dateiinhalt nur über den ausdrücklich freigegebenen Secret-Management-Weg in die Zielumgebung übernehmen. Schlüsseldatei niemals committen, protokollieren oder in Chatnachrichten einfügen. Die Variablen sind unabhängig von `MAIL_SECRET_KEY`; der Google-Helper verwendet einen eigenen AAD-Namensraum. Nach einer Änderung müssen neue Deployments erstellt werden. Bestehende verschlüsselte Tokens lassen sich mit einem ersetzten Schlüssel nicht mehr entschlüsseln.

## Google Cloud

1. Im bestehenden oder freigegebenen Google-Cloud-Projekt die Google Calendar API aktivieren.
2. OAuth-Zustimmungsbildschirm und Zielgruppe einrichten. Für eine Workspace-interne Anwendung kann „Internal“ genutzt werden, sofern alle autorisierenden Konten zur Organisation gehören. Andernfalls „External“ wählen und vorerst die vorgesehenen Konten als Testnutzer eintragen.
3. Einen OAuth-Client vom Typ „Web application“ erstellen.
4. Die Redirect-URI aus diesem Dokument unter „Authorized redirect URIs“ exakt eintragen. Keine Wildcards oder zusätzlichen Scopes hinzufügen.
5. Client-ID und Client-Secret ausschließlich in den oben genannten Vercel-Variablen hinterlegen.
6. Nach der technischen Prüfung den OAuth-Zustimmungsbildschirm gemäß Google-Anforderungen veröffentlichen und gegebenenfalls verifizieren lassen, bevor die Integration für weitere Konten bereitgestellt wird.

Die Anwendung fordert ausschließlich diese minimalen Read-only-Scopes an:

- `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
- `https://www.googleapis.com/auth/calendar.events.readonly`

Es werden keine Kalender oder Ereignisse verändert. Die OWNER-Einrichtung fordert den Kalendernamen (`summary`) zusätzlich zur Kalender-ID und Zeitzone an und zeigt ihn dort nur für die vorübergehende Personenzuordnung an. Dieser Name wird weder gespeichert noch protokolliert noch in andere Ansichten übernommen. ADMINs und alle Planungs-/Dienstplanansichten erhalten weiterhin nur neutrale, nummerierte Kalenderlabels. Der Events-Abruf fordert ausschließlich ID, Wiederholungsbezug, Status, Start-/Endzeit und die dafür nötige Ereigniszeitzone an. Ereignistitel, Beschreibung, Ort, Teilnehmende und sonstige Ereignisinhalte werden von Google nicht angefordert. Kalender-IDs werden dem Browser nur als kurzlebige, AES-256-GCM-verschlüsselte Handles übergeben. Im Server-Datensatz bleibt die externe Ressourcen-ID erhalten, weil sie für spätere Google-API-Aufrufe erforderlich ist; `display_name` ist stets `Google-Kalender`.

Die beiden vorbestehenden Namensfelder (`GoogleCalendarSelection.summary` und `PracticePlanningResourceMapping.display_name`) werden durch die additive Migration `20261215000000_remove_external_calendar_names` auf den neutralen Wert `Google-Kalender` gesetzt. Die ursprünglichen externen Namen sind danach absichtlich nicht wiederherstellbar. Der bedarfsgesteuerte Abruf erfolgt beim Öffnen der Planung, beim Laden der Kalenderverwaltung, beim Wechsel des Datumsbereichs und auf manuelle Anforderung über „Aktualisieren“; es gibt keinen Hintergrund-Synchronisationsjob und keine vollständige Kalenderkopie.

Fehlen OAuth-Konfiguration oder Verschlüsselungsschlüssel, zeigt die Verwaltungsansicht die fehlende Konfiguration an und startet keinen OAuth-Flow. Die Planung liefert `not_configured` statt Kalenderdaten oder Demo-Schichten.

## Provider- und Schichtdatenvertrag

Die interne Quelle ist `PracticePlanningSource` und wird über eine Providerkennung sowie Aktivierungs- und Verbindungsstatus geführt. Die Datenbank erlaubt mehrere gespeicherte Quellen je Praxis, aber höchstens eine führende Quelle: `leading_practice_id` ist eindeutig und muss der `practice_id` entsprechen. Google-Credentials, OAuth-Transaktionen und API-Aufrufe bleiben Google-spezifisch. Kalender-/Ressourcenzuordnungen zu `PracticePlanningPerson` liegen in `PracticePlanningResourceMapping`; zusammengesetzte Fremdschlüssel binden Quelle, Ressource, Person und Praxis an dieselbe Praxis.

Provider normalisieren geplante Schichten serverseitig in Praxis-ID, Quellen-ID, interne Personen-ID, UTC-Start/-Endzeit und IANA-Zeitzone. Bezeichnungen sind optional; der Google-Provider verwirft Kalender- und Ereignistitel vollständig. Wiederkehrende Google-Termine verwenden die Serienreferenz plus ursprünglichen Startzeitpunkt als Occurrence-Key. Bei Anbietern ohne stabile externe ID bleibt die externe Referenz `null`; eine Zeit-/Personenkombination ist nur eine momentane Anzeigeidentität und keine belastbare Referenz für gespeicherte Organisationspläne.

Externe Referenzen und Occurrence-Keys verlassen den Server nicht. Die Browseransicht erhält nur eine gehashte Schicht-ID und die für Tages-/Wochenrendering nötigen lokalen Datums- und Uhrzeitfelder. Ein IANA-Zeitzonenwert begleitet die serverseitige Normalisierung; UTC-Instants bewahren die eindeutige Identität über Sommerzeitwechsel. Für Herbstzeit-Doppelstunden bleiben die unterschiedlichen Instants und Occurrence-Keys unterscheidbar.

Die Ergebniszustände unterscheiden vollständigen Abruf mit Schichten (`complete`), vollständigen Abruf ohne Schichten (`empty`), unvollständigen Abruf, fehlende Konfiguration, Autorisierungsfehler und technischen Fehler. Nur `empty` bedeutet, dass ein erfolgreicher vollständiger Abruf keine Schichten enthielt. Teilabruf- oder Fehlerzustände werden nicht als Löschung/Abwesenheit ausgegeben. Es werden keine Schicht-Snapshots gespeichert.

## Testmodus und lokale Entwicklung

Bei einer externen OAuth-Anwendung im Google-Testing-Modus laufen Refresh-Tokens für diese Calendar-Scopes typischerweise nach sieben Tagen ab. Dann zeigt Patientenpfad eine erneute Autorisierung an. Für dauerhaften Betrieb muss der Consent-Screen-Veröffentlichungs- und Verifizierungsstatus mit Google geklärt sein.

Die Production-Redirect-URI darf nicht für Preview-Deployments verwendet werden, wenn diese dieselbe Produktionsdatenbank nutzen: der Callback landet auf der Production-Domain und die praxisgebundene OAuth-Transaktion ist dort nicht vorhanden. Preview- oder lokale Tests benötigen eine getrennte, ausdrücklich freigegebene Datenbank und eine dazu passende, separat registrierte Redirect-URI. Produktionsdatenbank-Migrationen oder Deployment sind nicht Teil dieser Repository-Implementierung.

## Datenbank-Rollout

Die vorbereitete Planungsmigrationsfolge besteht aus `20261213000000_add_google_calendar_planning` (2A), `20261214000000_add_provider_neutral_planning_sources` (2B) und `20261215000000_remove_external_calendar_names` (Datenschutzbereinigung). 2A und 2B bleiben unverändert, damit ein möglicher bereits gespeicherter Prisma-Checksum erhalten bleibt. Die Bereinigung ist eine eigene nachgelagerte Migration: sie normalisiert externe Namen in beiden Legacy-/generischen Namensfeldern, ohne Tabellen oder Zuordnungen zu löschen. Die 2B-Migration ergänzt die generische Quellen-/Ressourcenschicht, kopiert vorhandene Google-Verbindungen und Ressourcenzuordnungen und lässt die bisherigen Google-Tabellen als Legacy-Kompatibilität unangetastet.

Der aktuelle Produktionsstatus aller drei Migrationen ist **nicht verifiziert**. Es wurde keine Datenbankverbindung geöffnet und keine Migration ausgeführt. Vor jeder Produktionsfreigabe sind Ziel, tatsächliche Migrationshistorie, Schema, exakte SQL-Dateien und Checksumme gemäß [Deployment- und Datenbank-Runbook](deployment-and-database.md) read-only zu prüfen; nur ausstehende Migrationen werden in Zeitstempelreihenfolge eingeplant und für Production separat freigegeben. Die 2026-12-12-Migration zur Fragebogen-Artefaktausgabe ist eine separate, davorliegende Änderung und muss anhand der echten Zielhistorie unabhängig eingeordnet werden. Diese Repository-Implementierung allein ist keine Freigabe. Ohne passende Datenbankmigration und Google-Umgebungsvariablen ist die Integration nicht betriebsbereit.