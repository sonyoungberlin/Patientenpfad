"use client";

/**
 * Interaktives Formular für die Detailseite einer DigitalRequest.
 *
 * - Textfeld: patient_reference
 * - Checkboxen: Fragebogen-Blöcke (aus BLOCK_CATALOG)
 * - "Auswahl speichern": PATCH /api/digital-requests/[id]
 * - "Fragebogen senden": PATCH + POST /api/digital-requests/[id]/process
 *   Voraussetzung: patient_reference vorhanden, ≥1 Block ausgewählt,
 *   status nicht sent/closed/rejected.
 * - "Digitale Anfrage ablehnen": POST /api/digital-requests/[id]/reject
 *   Sendet Standard-Ablehnungsmail, setzt Status auf rejected.
 * - "Löschen": DELETE /api/digital-requests/[id]
 *   Hard-Delete ohne Mail. Nur wenn nicht sent/closed.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  PracticeConfirmationId,
  PracticeConfirmationSlot,
} from "@/lib/questionnaire/confirmation";
import { SelfCheckInQrOption } from "@/components/SelfCheckInQrOption";
import { groupQuestionnaireBlocks } from "@/lib/questionnaire/blockPresentation";

export type BlockChoice = {
  id: string;
  label: string;
};

type Props = {
  requestId: string;
  initialPatientReference: string | null;
  initialPatientRelationship?: string | null;
  initialNewPatientExceptionConfirmed?: boolean;
  initialSelectedBlockIds: string[];
  blocks: BlockChoice[];
  /** Wenn true, ist das Formular schreibgeschützt (status = sent/closed). */
  isSent?: boolean;
  isClosed?: boolean;
  /** Wenn true, wurde die Anfrage abgelehnt (status = rejected). */
  isRejected?: boolean;
  initialCompletionMessage?: string | null;
  /** Wenn true, darf die Anfrage nicht gelöscht werden (status = sent/closed). */
  canDelete?: boolean;
  practiceConfirmationSlots?: PracticeConfirmationSlot[];
};

export function DigitalRequestDetailClient({
  requestId,
  initialPatientReference,
  initialPatientRelationship = null,
  initialNewPatientExceptionConfirmed = false,
  initialSelectedBlockIds,
  blocks,
  isSent = false,
  isClosed = false,
  isRejected: isRejectedProp = false,
  initialCompletionMessage = null,
  canDelete = false,
  practiceConfirmationSlots = [],
}: Props) {
  const router = useRouter();
  const [patientReference, setPatientReference] = useState(
    initialPatientReference ?? "",
  );
  const [newPatientExceptionConfirmed, setNewPatientExceptionConfirmed] =
    useState(initialNewPatientExceptionConfirmed);
  const [exceptionSaving, setExceptionSaving] = useState(false);
  const [exceptionError, setExceptionError] = useState<string | null>(null);
  const [selfCheckInQrEnabled, setSelfCheckInQrEnabled] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const id of initialSelectedBlockIds) init[id] = true;
    return init;
  });
  const [selectedConfirmations, setSelectedConfirmations] = useState<
    Set<PracticeConfirmationId>
  >(() => new Set());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const [rejecting, setRejecting] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);

  const [completionMessage, setCompletionMessage] = useState(
    initialCompletionMessage ?? "",
  );
  const [completing, setCompleting] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(isClosed);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Effektiver Readonly-Zustand
  const isRejected = isRejectedProp || rejected;
  // Effektiver Readonly-Zustand: server-seitig versendet ODER lokal gerade versendet ODER abgelehnt.
  const isReadOnly = isSent || isClosed || sent || isRejected || completed;
  const quickCompletionMessages = [
    "Vielen Dank. Wir haben Ihre Information erhalten.",
    "Alles klar, danke. Wir besprechen das bei Ihrem Termin.",
    "Vielen Dank für Ihre Nachricht. Der Vorgang ist damit abgeschlossen.",
  ];

  function toggleBlock(id: string) {
    setSelected((prev) => ({ ...prev, [id]: !prev[id] }));
    setSaved(false);
  }

  const currentSelectedBlockIds = blocks
    .map((b) => b.id)
    .filter((id) => selected[id]);
  const blockGroups = groupQuestionnaireBlocks(blocks);

  const canSend =
    !isReadOnly &&
    (patientReference.trim() !== "" || newPatientExceptionConfirmed) &&
    currentSelectedBlockIds.length > 0;
  const hasPatientReference = patientReference.trim() !== "";

  async function handleNewPatientException() {
    const confirmed = !newPatientExceptionConfirmed;
    setExceptionSaving(true);
    setExceptionError(null);

    try {
      const res = await fetch(
        `/api/digital-requests/${requestId}/new-patient-exception`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmed }),
        },
      );
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        setNewPatientExceptionConfirmed(confirmed);
      } else {
        setExceptionError(data.error ?? "Fehler beim Speichern der Praxisentscheidung.");
      }
    } catch {
      setExceptionError("Netzwerkfehler.");
    } finally {
      setExceptionSaving(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    setError(null);

    try {
      const res = await fetch(`/api/digital-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_reference: patientReference.trim() || null,
          selected_block_ids: currentSelectedBlockIds,
          status: "in_review",
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        setSaved(true);
      } else {
        setError(data.error ?? "Fehler beim Speichern.");
      }
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSend() {
    setSending(true);
    setSendError(null);

    try {
      // 1. Aktuellen Stand speichern.
      const patchRes = await fetch(`/api/digital-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_reference: patientReference.trim() || null,
          selected_block_ids: currentSelectedBlockIds,
          status: "in_review",
        }),
      });
      const patchData = (await patchRes.json()) as {
        ok: boolean;
        error?: string;
      };
      if (!patchData.ok) {
        setSendError(patchData.error ?? "Fehler beim Speichern.");
        setSending(false);
        return;
      }

      // 2. Fragebogen-Link erzeugen und per Mail senden.
      const processRes = await fetch(
        `/api/digital-requests/${requestId}/process`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            selected_confirmation_ids: Array.from(selectedConfirmations),
            ...(completionMessage.trim()
              ? { completion_message: completionMessage.trim() }
              : {}),
            ...(hasPatientReference && selfCheckInQrEnabled
              ? { self_check_in_qr: true }
              : {}),
          }),
        },
      );
      const processData = (await processRes.json()) as {
        ok: boolean;
        error?: string;
      };
      if (processData.ok) {
        setSent(true);
      } else {
        setSendError(processData.error ?? "Fehler beim Versand.");
      }
    } catch {
      setSendError("Netzwerkfehler.");
    } finally {
      setSending(false);
    }
  }

  async function handleReject() {
    setRejecting(true);
    setRejectError(null);

    try {
      const res = await fetch(`/api/digital-requests/${requestId}/reject`, {
        method: "POST",
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        setRejected(true);
      } else {
        setRejectError(data.error ?? "Fehler beim Ablehnen.");
      }
    } catch {
      setRejectError("Netzwerkfehler.");
    } finally {
      setRejecting(false);
    }
  }

  async function handleComplete() {
    setCompleting(true);
    setCompletionError(null);

    try {
      const res = await fetch(`/api/digital-requests/${requestId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completion_message: completionMessage.trim() }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        setCompleted(true);
      } else {
        setCompletionError(data.error ?? "Fehler beim Abschließen.");
      }
    } catch {
      setCompletionError("Netzwerkfehler.");
    } finally {
      setCompleting(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm("Anfrage wirklich löschen?")) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/digital-requests/${requestId}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        router.push("/digital-requests");
      } else {
        setDeleteError(data.error ?? "Fehler beim Löschen.");
      }
    } catch {
      setDeleteError("Netzwerkfehler.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mt-8 space-y-6">
      {isReadOnly && !isRejected && (
        <p
          className="text-sm text-gray-500"
          data-testid="form-readonly-notice"
        >
          Das Formular ist schreibgeschützt, da der Fragebogen bereits versendet wurde.
        </p>
      )}

      {/* Lokal abgelehnte Anfrage – Hinweis */}
      {isRejected && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          data-testid="reject-notice"
        >
          <p className="font-medium">Anfrage wurde abgelehnt.</p>
          <p className="mt-1 text-red-700">
            Der Patient wurde per E-Mail benachrichtigt.
          </p>
        </div>
      )}

      {/* Lokal versendete Erfolgsmeldung */}
      {sent && (
        <div
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          data-testid="send-success-notice"
        >
          <p className="font-medium">Fragebogen wurde versendet.</p>
        </div>
      )}

      {completed && !isSent && (
        <div
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          data-testid="completion-success-notice"
        >
          <p className="font-medium">Antwort wurde versendet und Vorgang abgeschlossen.</p>
        </div>
      )}

      {/* Patientenreferenz */}
      <div>
        <div
          className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-4"
          data-testid="patient-assignment-gate"
        >
          <p className="mb-2 font-medium text-gray-800">Patientenzuordnung</p>
          <p className="mb-3 text-sm text-gray-600">
            Patientenangabe: {initialPatientRelationship === "existing_patient"
              ? "Bereits Patient/in"
              : initialPatientRelationship === "new_patient"
                ? "Neupatient/in"
                : "Nicht angegeben"}
          </p>
          <p className="mb-3 text-sm text-gray-600">
            {newPatientExceptionConfirmed
              ? "Versand ohne Patientennummer freigegeben"
              : "Versand ohne Patientennummer nicht freigegeben"}
          </p>
          {!isReadOnly && (
            <button
              type="button"
              onClick={handleNewPatientException}
              disabled={exceptionSaving}
              data-testid="new-patient-exception-btn"
              className="rounded border border-gray-400 px-3 py-2 text-sm font-medium text-gray-800 hover:bg-white disabled:opacity-50"
            >
              {exceptionSaving
                ? "Speichert…"
                : newPatientExceptionConfirmed
                  ? "Freigabe zurücknehmen"
                  : "Ohne Patientennummer fortfahren"}
            </button>
          )}
          {exceptionError && (
            <p className="mt-2 text-sm text-red-600" role="alert" data-testid="exception-error">
              {exceptionError}
            </p>
          )}
          {patientReference.trim() !== "" || newPatientExceptionConfirmed ? (
            <p className="mt-3 text-sm text-green-700" data-testid="gate-ready-notice">
              {newPatientExceptionConfirmed
                ? "Der Folgefragebogen wird ohne Patientennummer versendet. Die Patientennummer kann später zugeordnet werden."
                : "Die Zuordnungsvoraussetzung für den Folgefragebogen ist erfüllt."}
            </p>
          ) : (
            <p className="mt-3 text-sm text-amber-700" data-testid="gate-blocked-notice">
              Vor dem Versand zuerst eine Patientennummer zuordnen oder den Versand ohne Patientennummer freigeben.
            </p>
          )}
        </div>
        <label
          htmlFor="patient_reference"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Patientenreferenz / PVS-Nummer
        </label>
        <input
          id="patient_reference"
          type="text"
          value={patientReference}
          onChange={(e) => {
            if (isReadOnly) return;
            const nextValue = e.target.value;
            setPatientReference(nextValue);
            if (nextValue.trim() === "") setSelfCheckInQrEnabled(false);
            setSaved(false);
          }}
          readOnly={isReadOnly}
          disabled={isReadOnly}
          placeholder="z. B. PAT-12345"
          className={`w-full max-w-sm rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500${
            isReadOnly ? " cursor-not-allowed bg-gray-50 text-gray-500" : ""
          }`}
        />
        <p className="text-muted text-small" style={{ marginTop: "0.35rem" }}>
          Verwenden Sie nach Möglichkeit Ihre interne Praxisreferenz und keine unnötigen personenbezogenen Angaben.
        </p>
      </div>

      <SelfCheckInQrOption
        reference={patientReference}
        checked={selfCheckInQrEnabled}
        disabled={isReadOnly}
        onChange={setSelfCheckInQrEnabled}
      />

      {/* Block-Auswahl */}
      <fieldset disabled={isReadOnly} style={{ margin: "1.5rem 0", padding: 0, border: "none" }}>
        <legend style={{ marginBottom: "0.75rem", fontWeight: 500 }}>
          Fragebogen-Blöcke
        </legend>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {blockGroups.map((group) => (
            <fieldset key={group.id} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 500, marginBottom: "0.35rem" }}>{group.label}</legend>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                {group.blocks.map((b) => (
                  <label
                    key={b.id}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "0.75rem",
                      cursor: isReadOnly ? "not-allowed" : "pointer",
                      color: isReadOnly ? "#9ca3af" : undefined,
                      fontWeight: 400,
                    }}
                    data-block-choice={b.id}
                  >
                    <input
                      type="checkbox"
                      checked={!!selected[b.id]}
                      onChange={() => { if (!isReadOnly) toggleBlock(b.id); }}
                      disabled={isReadOnly}
                      style={{ marginTop: "0.2rem", flexShrink: 0, width: "1rem", height: "1rem" }}
                    />
                    <span>{b.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </fieldset>

      {practiceConfirmationSlots.length > 0 && (
        <fieldset disabled={isReadOnly} style={{ margin: "1.5rem 0", padding: 0, border: "none" }}>
          <legend style={{ marginBottom: "0.75rem", fontWeight: 500 }}>
            Bestätigungen
          </legend>
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {practiceConfirmationSlots.map((slot) => (
              <label key={slot.id} style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem" }}>
                <input
                  type="checkbox"
                  checked={selectedConfirmations.has(slot.id)}
                  disabled={isReadOnly}
                  onChange={(event) => {
                    setSelectedConfirmations((previous) => {
                      const next = new Set(previous);
                      event.target.checked ? next.add(slot.id) : next.delete(slot.id);
                      return next;
                    });
                  }}
                  data-confirmation-choice={slot.id}
                />
                <span style={{ whiteSpace: "pre-wrap" }}>{slot.text}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {/* Feedback + Buttons — nur wenn nicht schreibgeschützt */}
      {!isReadOnly && (
        <div className="space-y-3">
          {/* Einmalige abschließende Praxisantwort */}
          <div className="space-y-3 rounded-lg border border-green-200 bg-green-50 p-4">
            <div>
              <label
                htmlFor="completion_message"
                className="mb-1 block text-sm font-medium text-gray-800"
              >
                Antwort an Patient/in
              </label>
              <textarea
                id="completion_message"
                value={completionMessage}
                onChange={(event) => setCompletionMessage(event.target.value)}
                disabled={completing || completed}
                maxLength={1000}
                rows={3}
                className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 disabled:bg-gray-100"
                data-testid="completion-message-input"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {quickCompletionMessages.map((message) => (
                <button
                  key={message}
                  type="button"
                  onClick={() => setCompletionMessage(message)}
                  disabled={completing || completed}
                  className="rounded border border-green-300 bg-white px-3 py-2 text-left text-xs text-green-800 hover:bg-green-100 disabled:opacity-50"
                  data-testid="completion-quick-text"
                >
                  {message}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleComplete}
                disabled={!completionMessage.trim() || completing || completed || rejecting || sending || saving}
                className="rounded bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"
                data-testid="complete-btn"
              >
                {completing ? "Wird versendet…" : currentSelectedBlockIds.length > 0
                  ? "Nur Antwort senden & abschließen"
                  : "Antwort senden & abschließen"}
              </button>
              {completionError && (
                <span className="text-sm text-red-600" role="alert" data-testid="completion-error">
                  {completionError}
                </span>
              )}
            </div>
          </div>

          {/* Speichern */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || sending}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Speichert…" : "Auswahl speichern"}
            </button>

            {saved && (
              <span className="text-sm text-green-600" role="status">
                Gespeichert.
              </span>
            )}
            {error && (
              <span className="text-sm text-red-600" role="alert">
                {error}
              </span>
            )}
          </div>

          {/* Fragebogen senden */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend || sending || saving}
              data-testid="send-questionnaire-btn"
              className="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              {sending
                ? "Wird versendet…"
                : completionMessage.trim()
                  ? "Antwort und Fragebogen senden"
                  : "Fragebogen senden"}
            </button>

            {sendError && (
              <span className="text-sm text-red-600" role="alert" data-testid="send-error">
                {sendError}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Ablehnen-Button – nur wenn nicht readonly und nicht schon abgelehnt */}
      {!isSent && !isRejected && !sent && (
        <div className="space-y-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleReject}
              disabled={rejecting || deleting || saving || sending}
              data-testid="reject-btn"
              className="rounded border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {rejecting ? "Wird abgelehnt…" : "Digitale Anfrage ablehnen"}
            </button>
            {rejectError && (
              <span className="text-sm text-red-600" role="alert" data-testid="reject-error">
                {rejectError}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Löschen-Button – nur wenn nicht sent/closed */}
      {!isSent && !isClosed && (
        <div className="space-y-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting || rejecting || sending || saving}
              data-testid="delete-btn"
              className="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              {deleting ? "Wird gelöscht…" : "Löschen"}
            </button>
            {deleteError && (
              <span className="text-sm text-red-600" role="alert" data-testid="delete-error">
                {deleteError}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
