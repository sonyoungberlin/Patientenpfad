"use client";

import { useEffect, useState } from "react";
import { diagnosticKey, readPlanDiagnostic } from "@/lib/office/planning/organizationPlanDiagnostic";

export default function PlanDiagnosticPage() {
  const [report, setReport] = useState("");
  const [message, setMessage] = useState("");
  function refresh() {
    try {
      const saved = readPlanDiagnostic(window.localStorage);
      setReport(saved?.entries.length ? `[\n${saved.entries.map((entry) => JSON.stringify(entry)).join(",\n")}\n]` : "");
      setMessage("");
    } catch { setMessage("Browserspeicher nicht verfügbar."); }
  }
  useEffect(() => { refresh(); }, []);
  return <main className="organization-plans">
    <h1>Lokale Planöffnungsdiagnose</h1>
    <p>Nur technische Messpunkte aus diesem Browser. Auswahl und Bestätigung sind in Millisekunden seit Aktivierung angegeben. Auswahl: 0 = neuer Plan, 1 = gespeicherter Plan. Bestätigungsprüfung: 0 = unverändert, 1 = ungespeicherte Änderungen. Entscheidung: 0 = abbrechen, 1 = verwerfen. Weitere Zeiten sind Millisekunden ab Beginn des Abrufs; bei einem Endmarker folgt die Abschnittsdauer. Ein Limit-Marker bedeutet, dass weitere Aufrufe dieser Phase nicht aufgezeichnet werden.</p>
    <button type="button" onClick={refresh}>Erneut lesen</button>
    {report ? <>
      <pre aria-label="Diagnoseprotokoll" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{report}</pre>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(report); setMessage("Bericht kopiert."); }
        catch { setMessage("Kopieren nicht verfügbar. Der Bericht kann markiert werden."); }
      }}>Bericht kopieren</button>
      <button type="button" onClick={() => {
        try { window.localStorage.removeItem(diagnosticKey); setReport(""); setMessage("Bericht gelöscht."); }
        catch { setMessage("Löschen nicht möglich."); }
      }}>Löschen</button>
    </> : <p>Kein Diagnoseprotokoll vorhanden.</p>}
    <p role="status">{message}</p>
  </main>;
}