"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PracticeCaseProfile } from "@/lib/practiceProcesses";
import { processCategories } from "@/lib/practiceProcesses/processCategories";
import ProcessListFilter from "@/components/practice/ProcessListFilter";

export default function InternalProtocolNewClient({
  profiles,
}: {
  profiles: PracticeCaseProfile[];
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  async function handleStart(profile: PracticeCaseProfile) {
    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch("/api/workflow-cases/internal-protocol/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseProfileId: profile.id }),
      });
      const data = (await res.json()) as { ok: boolean; sessionId?: string; error?: string };
      if (!res.ok || !data.ok) {
        setStartError(data.error ?? "Sitzung konnte nicht gestartet werden.");
        setStarting(false);
        return;
      }
      if (typeof data.sessionId !== "string") {
        setStartError("Ungültige Antwort vom Server.");
        setStarting(false);
        return;
      }
      router.push(`/workflow-cases/internal-protocol/draft/m2?sessionId=${encodeURIComponent(data.sessionId)}`);
    } catch {
      setStartError("Netzwerkfehler. Bitte erneut versuchen.");
      setStarting(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <div>
        <h2 style={{ margin: 0 }}>Zentrale Vorlage auswählen</h2>
        <p className="text-small text-muted" style={{ margin: "0.35rem 0 0" }}>
          Die Vorlage ist der Ausgangspunkt für den Arbeitsprozess Ihrer Praxis.
        </p>
      </div>

      <ProcessListFilter empty="Keine zentralen Vorlagen verfügbar." rows={profiles.map((profile) => ({
        id: profile.id, title: profile.title, description: profile.description, categories: processCategories(profile.checkpointRefs),
        content: (
            <button
              key={profile.id}
              type="button"
              className="card"
              onClick={() => handleStart(profile)}
              disabled={starting}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                cursor: starting ? "wait" : "pointer",
                whiteSpace: "normal",
              }}
            >
              <div style={{ fontWeight: 600 }}>{profile.title}</div>
              {profile.description && (
                <div className="text-small text-muted" style={{ marginTop: "0.2rem" }}>
                  {profile.description}
                </div>
              )}
            </button>
        ),
      }))} />
      {startError && (
        <p className="text-small text-error" style={{ margin: 0 }}>
          {startError}
        </p>
      )}
    </div>
  );
}


