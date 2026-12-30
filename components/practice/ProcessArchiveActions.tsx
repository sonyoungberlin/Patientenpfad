"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ArchiveAction, ArchiveKind } from "@/lib/practiceProcesses/archive";

export default function ProcessArchiveActions({ kind, id, archived = false, afterDelete }: {
  kind: ArchiveKind; id: string; archived?: boolean; afterDelete?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ error: string; uses?: string[] } | null>(null);

  async function submit(action: ArchiveAction) {
    if (action === "delete" && !window.confirm("Diesen Inhalt endgültig löschen? Die Löschung kann nicht rückgängig gemacht werden.")) return;
    setPending(true);
    setFailure(null);
    try {
      const response = await fetch(`/api/work-process-archive/${kind}/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirm: action === "delete" }),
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
      </> : <button type="button" className="button-subtle" disabled={pending} onClick={() => void submit("archive")}>Archivieren</button>}
    </div>
    {failure && <div role="alert" className="text-error">
      <p>{failure.error}</p>
      {!!failure.uses?.length && <ul>{failure.uses.map((use) => <li key={use}>{use}</li>)}</ul>}
    </div>}
  </div>;
}