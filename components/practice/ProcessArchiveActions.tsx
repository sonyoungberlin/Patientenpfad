"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ArchiveAction, ArchiveKind } from "@/lib/practiceProcesses/archive";

export default function ProcessArchiveActions({ kind, id, archived = false, afterDelete, allowSeriesDelete = false }: {
  kind: ArchiveKind; id: string; archived?: boolean; afterDelete?: string; allowSeriesDelete?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ error: string; uses?: Array<string | { label: string; href?: string }> } | null>(null);

  async function submit(action: ArchiveAction) {
    if ((action === "delete" || action === "delete-series") && !window.confirm(action === "delete-series"
      ? "Alle archivierten und ungenutzten Fassungen dieser Reihe endgültig löschen? Diese Aktion kann nicht rückgängig gemacht werden."
      : "Diesen Inhalt endgültig löschen? Die Löschung kann nicht rückgängig gemacht werden.")) return;
    setPending(true);
    setFailure(null);
    try {
      const response = await fetch(`/api/work-process-archive/${kind}/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirm: action === "delete" || action === "delete-series" }),
      });
      const result = await response.json();
      if (!response.ok) {
        setFailure({ error: result.error ?? "Die Aktion ist fehlgeschlagen.", uses: result.uses });
        return;
      }
      if (action === "delete" && afterDelete) router.replace(afterDelete);
      router.refresh();
    } catch {
      setFailure({ error: "Die Aktion konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut." });
    } finally {
      setPending(false);
    }
  }

  return <div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
      {archived ? <>
        <button type="button" disabled={pending} onClick={() => void submit("restore")}>Wiederherstellen</button>
        <button type="button" className="button-subtle" disabled={pending} onClick={() => void submit("delete")}>Endgültig löschen</button>
        {kind === "published" && allowSeriesDelete && <button type="button" className="button-subtle" disabled={pending} onClick={() => void submit("delete-series")}>Gesamte Reihe löschen</button>}
      </> : <button type="button" className="button-subtle" disabled={pending} onClick={() => void submit("archive")}>Archivieren</button>}
    </div>
    {failure && <div role="alert" className="text-error">
      <p>{failure.error}</p>
      {!!failure.uses?.length && <ul>{failure.uses.map((use, index) => {
        const label = typeof use === "string" ? use : use.label;
        const href = typeof use === "string" ? undefined : use.href;
        return <li key={`${label}-${index}`}>{href ? <Link href={href}>{label}</Link> : label}</li>;
      })}</ul>}
    </div>}
  </div>;
}