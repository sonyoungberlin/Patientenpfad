/**
 * Phase B Schritt 4: POST /api/digital-requests/[id]/process
 *
 * Aus einer gespeicherten DigitalRequest wird ein individueller
 * PatientQuestionnaireSession-Link erzeugt und per Mail an den Einreicher
 * geschickt. Nach erfolgreichem Versand wird die DigitalRequest auf
 * `status = "sent"` gesetzt und mit der erzeugten Session verknüpft.
 *
 * Rechte: OWNER / ADMIN / USER / INBOX_ONLY via Digital-Request-Work-Guard.
 * Nicht eingeloggt → 401.
 *
 * Fehlerverhalten:
 *   - 404: Anfrage unbekannt oder fremde Practice.
 *   - 409: Anfrage bereits "sent" oder "closed".
 *   - 400: Gate/Patientenreferenz fehlt | selected_block_ids fehlen / ungültig |
 *          submitter_email fehlt.
 *   - 500 (mail_failed): Mail-Versand schlug fehl; DigitalRequest wird
 *          NICHT auf "sent" gesetzt.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDigitalRequestWorkAccess } from "@/lib/authz";
import { getOwnershipFilter } from "@/lib/digitalRequests/practiceScope";
import { BLOCK_CATALOG } from "@/lib/questionnaire/blockCatalog";
import { createQuestionnaireSession } from "@/lib/questionnaire/createSession";
import { sendDigitalRequestTokenEmail } from "@/lib/mail/sendDigitalRequestTokenEmail";
import {
  buildPracticeConfirmationSlots,
  parseSelectedPracticeConfirmationIds,
  selectPracticeConfirmationSlots,
} from "@/lib/questionnaire/confirmation";
import { appendSelfCheckInQrFlag } from "@/lib/selfCheckInQr";
import { hasDigitalRequestFollowUpGate } from "@/lib/digitalRequests/followUpGate";
import { buildDigitalRequestFollowUpSnapshot } from "@/lib/questionnaire/digitalRequestSnapshot";

/** Status-Werte, bei denen kein erneuter Prozess erlaubt ist. */
const TERMINAL_STATUSES = new Set(["sent", "closed", "rejected"]);
const MAX_COMPLETION_MESSAGE_LENGTH = 1000;

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { account, error } = await requireDigitalRequestWorkAccess(req);
  if (error) return error;

  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const rawCompletionMessage = body.completion_message;
  if (
    rawCompletionMessage !== undefined &&
    rawCompletionMessage !== null &&
    typeof rawCompletionMessage !== "string"
  ) {
    return NextResponse.json(
      { ok: false, error: "Die Antwort muss Text sein." },
      { status: 400 },
    );
  }
  const completionMessage =
    typeof rawCompletionMessage === "string"
      ? rawCompletionMessage.trim()
      : "";
  if (completionMessage.length > MAX_COMPLETION_MESSAGE_LENGTH) {
    return NextResponse.json(
      {
        ok: false,
        error: `Die Antwort darf höchstens ${MAX_COMPLETION_MESSAGE_LENGTH} Zeichen enthalten.`,
      },
      { status: 400 },
    );
  }
  const requestedSelfCheckInQr = body.self_check_in_qr === true;
  const selectedConfirmationIds = parseSelectedPracticeConfirmationIds(
    body.selected_confirmation_ids,
  );
  if (!selectedConfirmationIds) {
    return NextResponse.json(
      { ok: false, error: "Ungültige Bestätigungs-Auswahl." },
      { status: 400 },
    );
  }

  // --- DigitalRequest laden ---
  const dr = await prisma.digitalRequest.findFirst({
    where: { id, ...getOwnershipFilter(account), request_type: "patient", deleted_at: null },
    select: {
      id: true,
      status: true,
      submitter_name: true,
      submitter_email: true,
      birth_date: true,
      patient_relationship: true,
      request_intent: true,
      concern_text: true,
      requested_topics: true,
      patient_reference: true,
      new_patient_exception_confirmed_at: true,
      selected_block_ids: true,
      birth_date_hash: true,
      owner_account_id: true,
      owner_practice_id: true,
      owner_practice: {
        select: {
          id: true,
          name: true,
          message_signature: true,
          questionnaire_confirmation_text_1: true,
          questionnaire_confirmation_text_2: true,
          questionnaire_confirmation_text_3: true,
        },
      },
    },
  });

  if (!dr) {
    return NextResponse.json(
      { ok: false, error: "Anfrage nicht gefunden." },
      { status: 404 },
    );
  }

  if (!hasDigitalRequestFollowUpGate(dr)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Vor dem Versand muss zuerst eine Patientenreferenz zugeordnet oder die Neupatienten-Ausnahme bestätigt werden.",
      },
      { status: 400 },
    );
  }

  // --- Terminal-Status prüfen (409) ---
  if (TERMINAL_STATUSES.has(dr.status)) {
    return NextResponse.json(
      {
        ok: false,
        error: `Anfrage hat bereits den Status "${dr.status}" und kann nicht erneut verarbeitet werden.`,
      },
      { status: 409 },
    );
  }

  // --- submitter_email muss vorhanden sein (sollte immer der Fall sein) ---
  if (!dr.submitter_email) {
    return NextResponse.json(
      { ok: false, error: "Keine Empfänger-E-Mail vorhanden." },
      { status: 400 },
    );
  }

  // --- patient_reference ist regulär erforderlich; die bestätigte
  //     Neupatienten-Ausnahme darf den Session-Service einmalig passieren ---
  const patientReference =
    typeof dr.patient_reference === "string"
      ? dr.patient_reference.trim()
      : "";
  const hasConfirmedNewPatientException =
    dr.new_patient_exception_confirmed_at != null;
  if (!patientReference && !hasConfirmedNewPatientException) {
    return NextResponse.json(
      { ok: false, error: "Patientenreferenz fehlt. Bitte zuerst die Anfrage ausfüllen." },
      { status: 400 },
    );
  }

  // --- selected_block_ids muss Array mit ≥1 gültigem Block sein (400) ---
  const rawBlockIds = dr.selected_block_ids;
  if (
    !Array.isArray(rawBlockIds) ||
    rawBlockIds.length === 0
  ) {
    return NextResponse.json(
      { ok: false, error: "Keine Block-IDs ausgewählt. Bitte zuerst die Anfrage ausfüllen." },
      { status: 400 },
    );
  }
  const selectedBlockIds = rawBlockIds as string[];
  const invalidIds = selectedBlockIds.filter((bid) => !(bid in BLOCK_CATALOG));
  if (invalidIds.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        error: "Ungültige Block-IDs in der Anfrage.",
        invalid_ids: invalidIds,
      },
      { status: 400 },
    );
  }

  const practiceConfirmations = selectPracticeConfirmationSlots(
    buildPracticeConfirmationSlots(dr.owner_practice ?? {}),
    selectedConfirmationIds,
  );
  if (practiceConfirmations.length !== selectedConfirmationIds.length) {
    return NextResponse.json(
      { ok: false, error: "Eine ausgewählte Bestätigung ist nicht verfügbar." },
      { status: 400 },
    );
  }

  // --- Session erzeugen ---
  const origin = req.nextUrl.origin;
  const { sessionId, tokenLink } = await createQuestionnaireSession({
    selectedBlockIds,
    patientReference: patientReference || null,
    ...(hasConfirmedNewPatientException && !patientReference
      ? {
          allowUnassignedDigitalRequestFollowUp: true,
          source: "digital_request_follow_up" as const,
        }
      : {}),
    patientLanguage: "de",
    ownerAccountId: dr.owner_account_id,
    ownerPracticeId: dr.owner_practice_id ?? null,
    birthDateHash: dr.birth_date_hash ?? null,
    ...(!patientReference
      ? {
          digitalRequestSnapshot: buildDigitalRequestFollowUpSnapshot({
            submitter_name: dr.submitter_name,
            birth_date: dr.birth_date,
            submitter_email: dr.submitter_email,
            patient_relationship: dr.patient_relationship,
            request_intent: dr.request_intent,
            concern_text: dr.concern_text,
            requested_topics: dr.requested_topics,
          }),
        }
      : {}),
    practiceConfirmations,
    origin,
  });
  const questionnaireUrl = appendSelfCheckInQrFlag(
    tokenLink,
    patientReference,
    requestedSelfCheckInQr,
  );

  // --- Mail senden (vor DB-Update; bei Fehler kein Status-Update) ---
  const practiceName = dr.owner_practice?.name ?? "Ihre Praxis";
  const practiceSignature = dr.owner_practice?.message_signature ?? null;

  try {
    await sendDigitalRequestTokenEmail({
      to: dr.submitter_email,
      questionnaireUrl,
      ...(completionMessage ? { message: completionMessage } : {}),
      practiceName,
      practiceSignature,
      practiceId: dr.owner_practice_id ?? null,
    });
  } catch (mailErr) {
    console.error("[digital-request/process] Mailversand fehlgeschlagen", mailErr);
    return NextResponse.json(
      { ok: false, error: "Mailversand fehlgeschlagen." },
      { status: 500 },
    );
  }

  // --- DigitalRequest auf sent setzen und Session verknüpfen ---
  await prisma.digitalRequest.update({
    where: { id: dr.id },
    data: {
      status: "sent",
      questionnaire_session_id: sessionId,
      sent_at: new Date(),
      ...(completionMessage ? { completion_message: completionMessage } : {}),
    },
  });

  return NextResponse.json({ ok: true, status: "sent", sessionId });
}
