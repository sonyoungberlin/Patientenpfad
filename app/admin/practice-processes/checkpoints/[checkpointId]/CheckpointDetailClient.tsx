"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { PracticeCheckpointAnchor } from "@/lib/practiceProcesses";
import { toLibraryId } from "@/lib/practiceProcesses";

type CheckpointDraft = {
  title: string;
  description: string;
  orientationHint: string;
  organizationallyDelegable?: boolean;
  orientationAnchors: PracticeCheckpointAnchor[];
};

type LabelOption = { id: string; name: string };

type SaveState = "idle" | "saving" | "success" | "error";

/** Nächste freie Anker-ID im Format `{checkpointId}-aN`. */
function nextAnchorId(checkpointId: string, existing: string[]): string {
  const taken = new Set(existing);
  let n = 1;
  while (taken.has(`${checkpointId}-a${n}`)) n++;
  return `${checkpointId}-a${n}`;
}

function moveItem<T>(arr: T[], from: number, to: number): T[] {
  const result = [...arr];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

function draftsEqual(a: CheckpointDraft, b: CheckpointDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const textareaStyle: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "inherit",
  width: "100%",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  background: "var(--background)",
  padding: "0.25rem 0.5rem",
  resize: "vertical",
};

export default function CheckpointDetailClient({
  initialDraft,
  fixedId,
  initialLabels = [],
  initialLabelIds = [],
  returnTo = "/admin/practice-processes/checkpoints",
  existingIds = [],
  existingTitles = [],
  canDelete = false,
}: {
  initialDraft: CheckpointDraft;
  fixedId?: string;
  initialLabels?: LabelOption[];
  initialLabelIds?: string[];
  returnTo?: string;
  existingIds?: string[];
  existingTitles?: string[];
  canDelete?: boolean;
}) {
  const router = useRouter();
  const [persistedId, setPersistedId] = useState(fixedId);
  const [draft, setDraft] = useState(initialDraft);
  const [savedDraft, setSavedDraft] = useState(initialDraft);
  const [labels, setLabels] = useState(initialLabels);
  const [draftLabelIds, setDraftLabelIds] = useState(initialLabelIds);
  const [savedLabelIds, setSavedLabelIds] = useState(initialLabelIds);
  const [newLabelName, setNewLabelName] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const pendingFocusIndex = useRef<number | null>(null);

  const displayId = persistedId ?? toLibraryId(draft.title);
  const isNew = persistedId === undefined;
  const isNewRoute = fixedId === undefined;
  const titleFilled = draft.title.trim() !== "";
  const isDuplicateId = isNew && titleFilled && existingIds.includes(displayId);
  const isDuplicateTitle =
    isNew &&
    titleFilled &&
    existingTitles.some((t) => t.trim().toLowerCase() === draft.title.trim().toLowerCase());

  const contentDirty = !draftsEqual(draft, savedDraft);
  const normalizedDraftLabelIds = [...new Set(draftLabelIds)].sort();
  const normalizedSavedLabelIds = [...new Set(savedLabelIds)].sort();
  const labelsDirty = JSON.stringify(normalizedDraftLabelIds) !== JSON.stringify(normalizedSavedLabelIds);
  const isDirty = contentDirty || labelsDirty;

  const canSave =
    titleFilled &&
    !isDuplicateId &&
    !isDuplicateTitle &&
    (!contentDirty && !isNew || draft.orientationAnchors.length > 0) &&
    saveState !== "saving" &&
    isDirty;

  // Warnung beim Verlassen mit ungespeicherten Änderungen
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  async function handleSave() {
    if (!canSave) return;
    setSaveState("saving");
    setSaveError(null);
    setLabelError(null);
    let targetId = persistedId;
    try {
      if (contentDirty || isNew) {
        const url = isNew ? "/api/admin/checkpoints" : `/api/admin/checkpoints/${persistedId}`;
        const method = isNew ? "POST" : "PUT";
        const payload = isNew ? { id: displayId, ...draftPayload() } : draftPayload();
        const response = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await response.json() as {
          ok: boolean;
          error?: string;
          checkpoint?: {
            id: string;
            title: string;
            description?: string;
            orientationHint?: string;
            organizationallyDelegable?: boolean;
            orientationAnchors?: PracticeCheckpointAnchor[];
          };
        };
        if (!response.ok || !json.ok || !json.checkpoint) {
          setSaveState("error");
          setSaveError(json.error ?? "Checkpoint konnte nicht gespeichert werden.");
          return;
        }
        targetId = json.checkpoint.id;
        setPersistedId(targetId);
        const persistedDraft: CheckpointDraft = {
          title: json.checkpoint.title,
          description: json.checkpoint.description ?? "",
          orientationHint: json.checkpoint.orientationHint ?? "",
          organizationallyDelegable: json.checkpoint.organizationallyDelegable ?? false,
          orientationAnchors: [...(json.checkpoint.orientationAnchors ?? [])],
        };
        setDraft(persistedDraft);
        setSavedDraft(persistedDraft);
      }

      if (labelsDirty && targetId) {
        const response = await fetch(`/api/admin/checkpoint-labels/assignments/${targetId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ labelIds: normalizedDraftLabelIds }),
        });
        const result = await response.json() as { ok?: boolean; error?: string; labelIds?: string[] };
        if (!response.ok || !result.ok) {
          setSaveState("error");
          setSaveError(contentDirty
            ? `Checkpoint gespeichert, Labels aber nicht: ${result.error ?? "Speichern fehlgeschlagen."} Bitte Labels erneut speichern.`
            : result.error ?? "Labels konnten nicht gespeichert werden.");
          return;
        }
        const savedIds = result.labelIds ?? normalizedDraftLabelIds;
        setDraftLabelIds(savedIds);
        setSavedLabelIds(savedIds);
      }

      setSaveState("success");
      if (isNewRoute && targetId) {
        router.push(`/admin/practice-processes/checkpoints/${targetId}?returnTo=${encodeURIComponent(returnTo)}`);
      }
    } catch {
      setSaveState("error");
      setSaveError(contentDirty ? "Speichern fehlgeschlagen. Prüfe, ob der Checkpoint oder die Labels bereits gespeichert wurden, und versuche es erneut." : "Labels konnten wegen eines Netzwerkfehlers nicht gespeichert werden.");
    }
  }

  async function createLabelInEditor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLabelError(null);
    try {
      const response = await fetch("/api/admin/checkpoint-labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newLabelName }),
      });
      const result = await response.json() as { ok?: boolean; error?: string; label?: LabelOption };
      if (!response.ok || !result.ok || !result.label) {
        setLabelError(result.error ?? "Label konnte nicht erstellt werden.");
        return;
      }
      setLabels((current) => [...current, result.label!].sort((a, b) => a.name.localeCompare(b.name, "de")));
      setDraftLabelIds((current) => [...current, result.label!.id]);
      setNewLabelName("");
    } catch {
      setLabelError("Label konnte wegen eines Netzwerkfehlers nicht erstellt werden.");
    }
  }

  async function handleDelete() {
    if (!persistedId || !window.confirm(`Checkpoint „${draft.title}“ wirklich dauerhaft löschen?`)) return;
    setSaveState("saving");
    setSaveError(null);
    try {
      const res = await fetch(`/api/admin/checkpoints/${persistedId}`, { method: "DELETE" });
      const json = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setSaveState("error");
        setSaveError(json.error ?? "Löschen fehlgeschlagen.");
        return;
      }
      router.push(returnTo);
      router.refresh();
    } catch {
      setSaveState("error");
      setSaveError("Netzwerkfehler. Bitte erneut versuchen.");
    }
  }

  function draftPayload() {
    return {
      title: draft.title.trim(),
      description: draft.description,
      orientationHint: draft.orientationHint,
      organizationallyDelegable: draft.organizationallyDelegable ?? false,
      orientationAnchors: draft.orientationAnchors,
    };
  }

  return (
    <main style={{ display: "grid", gap: "1.5rem", maxWidth: "var(--main-max-width)" }}>
      <section style={{ display: "grid", gap: "0.5rem" }}>
        <Link href={returnTo} className="text-small text-muted">
          ← Checkpoint-Bibliothek
        </Link>
        {persistedId && (
          <Link
            href={`/admin/practice-processes/checkpoints/new?copyFrom=${persistedId}&returnTo=${encodeURIComponent(returnTo)}`}
            className="text-small text-muted"
            style={{ justifySelf: "end" }}
          >
            Duplizieren
          </Link>
        )}

        {/* Titel */}
        <input
          value={draft.title}
          onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
          style={{
            fontSize: "1.5rem",
            fontWeight: 700,
            fontFamily: "inherit",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "0.25rem 0.5rem",
            width: "100%",
            background: "var(--background)",
            color: "var(--foreground)",
          }}
        />

        {/* ID */}
        <p className="text-small text-muted" style={{ margin: 0 }}>
          ID: <code>{displayId}</code>
        </p>
        {(isDuplicateId || isDuplicateTitle) && (
          <p className="text-small text-error" style={{ margin: 0 }}>
            {isDuplicateId && isDuplicateTitle
              ? "Titel und ID existieren bereits in der Bibliothek."
              : isDuplicateId
              ? "Diese ID existiert bereits in der Bibliothek."
              : "Dieser Titel existiert bereits in der Bibliothek."}
          </p>
        )}

        <label><input type="checkbox" name="organizationallyDelegable" checked={draft.organizationallyDelegable ?? false}
          onChange={(event) => setDraft((current) => ({ ...current, organizationallyDelegable: event.target.checked }))} />
          Als organisatorisch delegierbare Tätigkeit anbieten
        </label>

        {/* Orientierungshinweis — kein fachlicher Definitionsbestandteil */}
        <div style={{ marginTop: "0.5rem" }}>
          <span className="text-small text-muted">Orientierungshinweis</span>
          <textarea
            className="text-muted"
            value={draft.orientationHint}
            onChange={(e) => setDraft((prev) => ({ ...prev, orientationHint: e.target.value }))}
            rows={2}
            style={{ ...textareaStyle, marginTop: "0.25rem" }}
          />
        </div>

        {/* Beschreibung */}
        <div>
          <span className="text-small text-muted">Beschreibung</span>
          <textarea
            className="text-muted"
            value={draft.description}
            onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
            rows={3}
            style={{ ...textareaStyle, marginTop: "0.25rem" }}
          />
        </div>

        <fieldset style={{ display: "grid", gap: "0.5rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.75rem" }}>
          <legend>Labels</legend>
          {labels.length ? labels.map((label) => (
            <label key={label.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input
                type="checkbox"
                checked={draftLabelIds.includes(label.id)}
                disabled={saveState === "saving"}
                onChange={(event) => setDraftLabelIds((current) => event.target.checked
                  ? [...new Set([...current, label.id])]
                  : current.filter((id) => id !== label.id))}
              />
              {label.name}
            </label>
          )) : <span className="text-small text-muted">Noch keine Labels angelegt.</span>}
          <form onSubmit={createLabelInEditor} style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
            <label htmlFor="editor-new-label" className="text-small">Neues Label</label>
            <input id="editor-new-label" value={newLabelName} maxLength={80} onChange={(event) => setNewLabelName(event.target.value)} />
            <button type="submit" disabled={saveState === "saving" || !newLabelName.trim()}>Erstellen und auswählen</button>
          </form>
          {labelError && <p role="alert" className="text-small text-error" style={{ margin: 0 }}>{labelError}</p>}
        </fieldset>
      </section>

      {/* Orientierungsfragen (Feld: orientationAnchors) */}
      <section style={{ display: "grid", gap: "0.75rem" }}>
        <h2 style={{ marginBottom: 0 }}>
          Orientierungsfragen ({draft.orientationAnchors.length})
        </h2>
        {draft.orientationAnchors.map((anchor, index) => (
          // key includes index so defaultValue resets after any array mutation
          <div key={`${anchor.id}-${index}`} style={{ display: "grid", gap: "0.2rem" }}>
            <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <input
                type="text"
                inputMode="numeric"
                defaultValue={index + 1}
                onBlur={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  const max = draft.orientationAnchors.length;
                  if (isNaN(parsed) || parsed < 1 || parsed > max || parsed === index + 1) return;
                  setDraft((prev) => ({
                    ...prev,
                    orientationAnchors: moveItem(prev.orientationAnchors, index, parsed - 1),
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                style={{
                  width: "2.5rem",
                  textAlign: "center",
                  fontFamily: "inherit",
                  fontSize: "inherit",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  padding: "0.25rem 0.25rem",
                  background: "var(--background)",
                  color: "var(--foreground)",
                  flexShrink: 0,
                }}
              />
              <input
                value={anchor.text}
                ref={(el) => {
                  if (el && pendingFocusIndex.current === index) {
                    el.focus();
                    pendingFocusIndex.current = null;
                  }
                }}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    orientationAnchors: prev.orientationAnchors.map((a, i) =>
                      i === index ? { ...a, text: e.target.value } : a
                    ),
                  }))
                }
                style={{
                  flex: 1,
                  fontFamily: "inherit",
                  fontSize: "inherit",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  padding: "0.25rem 0.5rem",
                  background: "var(--background)",
                  color: "var(--foreground)",
                }}
              />
              <button
                type="button"
                className="text-small text-muted"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    orientationAnchors: prev.orientationAnchors.filter((_, i) => i !== index),
                  }))
                }
                style={{ background: "transparent", border: "none", cursor: "pointer", flexShrink: 0 }}
              >
                Löschen
              </button>
            </div>
            <span className="text-small text-muted">ID: {anchor.id}</span>
          </div>
        ))}
        {draft.orientationAnchors.length === 0 && (
          <p className="text-small text-error" style={{ margin: 0 }}>
            Mindestens eine Orientierungsfrage ist erforderlich.
          </p>
        )}
        <button
          type="button"
          className="text-small"
          onClick={() => {
            pendingFocusIndex.current = draft.orientationAnchors.length;
            setDraft((prev) => ({
              ...prev,
              orientationAnchors: [
                ...prev.orientationAnchors,
                {
                  id: nextAnchorId(displayId, prev.orientationAnchors.map((a) => a.id)),
                  text: "",
                },
              ],
            }));
          }}
        >
          + Orientierungsfrage
        </button>
      </section>

      {/* Speichern */}
      <section style={{ display: "grid", gap: "0.5rem" }}>
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          style={{ justifySelf: "start" }}
        >
          {saveState === "saving" ? "Wird gespeichert …" : "Speichern"}
        </button>
        {persistedId && canDelete && (
          <button type="button" data-delete-checkpoint onClick={() => void handleDelete()} disabled={saveState === "saving"}>
            Löschen
          </button>
        )}
        {isDirty && saveState !== "saving" && saveState !== "success" && (
          <p className="text-small text-muted" style={{ margin: 0 }}>
            Ungespeicherte Änderungen.
          </p>
        )}
        {saveState === "error" && (
          <p className="text-small text-error" style={{ margin: 0 }}>
            {saveError}
          </p>
        )}
        {saveState === "success" && !isDirty && (
          <p role="status" className="text-small" style={{ margin: 0, color: "var(--success, green)" }}>
            Erfolgreich gespeichert.
          </p>
        )}
      </section>
    </main>
  );
}
