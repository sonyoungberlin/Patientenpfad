/**
 * Phase B Schritt 2: Detailseite für eine einzelne DigitalRequest.
 *
 * Guard:
 *   - dedizierter Digital-Request-Work-Guard einschließlich INBOX_ONLY
 *
 * Zeigt: Name, E-Mail, Eingangsdatum, Anliegen, Status.
 * Formular: patient_reference, Block-Auswahl (BLOCK_CATALOG), Speichern.
 *
 * Fremde / gelöschte Anfragen → notFound().
 */

import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireDigitalRequestWorkAccessFromCookies } from "@/lib/authz";
import {
  BLOCK_CATALOG,
} from "@/lib/questionnaire/blockCatalog";
import { QUESTIONNAIRE_BLOCK_IDS_PRESENTATION } from "@/lib/questionnaire/blockPresentation";
import { getOwnershipFilter } from "@/lib/digitalRequests/practiceScope";
import { DigitalRequestDetailClient } from "@/components/DigitalRequestDetailClient";
import { topicLabel } from "@/lib/digitalRequests/topics";
import { buildPracticeConfirmationSlots } from "@/lib/questionnaire/confirmation";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  new: "Neu",
  in_review: "In Bearbeitung",
  sent: "Versendet",
  closed: "Abgeschlossen",
  rejected: "Abgelehnt",
};

const PATIENT_RELATIONSHIP_LABEL: Record<string, string> = {
  existing_patient: "Bereits Patient/in",
  new_patient: "Neu in der Praxis",
};

const REQUEST_INTENT_LABEL: Record<string, string> = {
  existing_appointment: "Ergänzung zu bestehendem Termin",
  appointment_request: "Terminanfrage",
  digital_request: "Digitale Anfrage",
};

function statusBadgeClass(status: string): string {
  switch (status) {
    case "new":
      return "bg-blue-100 text-blue-800";
    case "in_review":
      return "bg-orange-100 text-orange-800";
    case "sent":
      return "bg-yellow-100 text-yellow-800";
    case "closed":
      return "bg-gray-100 text-gray-600";
    case "rejected":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-600";
  }
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("de-DE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function DigitalRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const account = await requireDigitalRequestWorkAccessFromCookies();
  if (!account) {
    redirect("/");
  }

  const { id } = await params;

  const request = await prisma.digitalRequest.findFirst({
    where: {
      id,
      ...getOwnershipFilter(account),
      request_type: "patient",
      deleted_at: null,
    },
    select: {
      id: true,
      createdAt: true,
      submitter_name: true,
      submitter_email: true,
      birth_date: true,
      requested_topics: true,
      patient_relationship: true,
      request_intent: true,
      concern_text: true,
      new_patient_exception_confirmed_at: true,
      status: true,
      patient_reference: true,
      selected_block_ids: true,
      questionnaire_session_id: true,
      sent_at: true,
      completion_message: true,
      completed_at: true,
      owner_practice: {
        select: {
          questionnaire_confirmation_text_1: true,
          questionnaire_confirmation_text_2: true,
          questionnaire_confirmation_text_3: true,
        },
      },
    },
  });

  if (!request) {
    notFound();
  }

  const isSent = request.status === "sent";
  const isClosed = request.status === "closed";
  const isRejected = request.status === "rejected";

  // selected_block_ids ist Json? – wir caste auf string[] (leer falls null)
  const savedBlockIds: string[] = Array.isArray(request.selected_block_ids)
    ? (request.selected_block_ids as string[])
    : [];

  const blocks = QUESTIONNAIRE_BLOCK_IDS_PRESENTATION.map((bid) => ({
    id: bid,
    label: BLOCK_CATALOG[bid]?.label ?? bid,
  }));

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      {/* Zurück-Link */}
      <div className="mb-6">
        <Link
          href="/digital-requests"
          className="text-sm text-blue-600 hover:underline"
        >
          ← Alle Anfragen
        </Link>
      </div>

      <h1 className="mb-6 text-2xl font-semibold">
        {isClosed ? "Anfrage (abgeschlossen)" : isSent ? "Anfrage (versendet)" : isRejected ? "Anfrage (abgelehnt)" : "Anfrage bearbeiten"}
      </h1>

      {/* Versand-Hinweis (sent) */}
      {isSent && (
        <div
          className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          data-testid="sent-notice"
        >
          <p className="font-medium">Fragebogen wurde versendet.</p>
          {request.sent_at && (
            <p className="mt-1 text-green-700">
              Versandzeitpunkt: {formatDate(request.sent_at)}
            </p>
          )}
          {request.questionnaire_session_id && (
            <p className="mt-2">
              <Link
                href={`/questionnaires/${request.questionnaire_session_id}`}
                className="font-medium text-green-700 underline hover:text-green-900"
                data-testid="questionnaire-link"
              >
                Zum erzeugten Fragebogen →
              </Link>
            </p>
          )}
        </div>
      )}

      {/* Ablehnungs-Hinweis (rejected) */}
      {isRejected && (
        <div
          className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          data-testid="rejected-notice"
        >
          <p className="font-medium">Anfrage wurde abgelehnt.</p>
          <p className="mt-1 text-red-700">
            Der Patient wurde per E-Mail über die Ablehnung informiert.
          </p>
        </div>
      )}

      {(request.status === "closed" || request.status === "sent") && request.completion_message && (
        <div
          className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
          data-testid="completion-notice"
        >
          <p className="font-medium">Antwort der Praxis</p>
          <p className="mt-2 whitespace-pre-wrap">{request.completion_message}</p>
          {request.status === "closed" && request.completed_at && (
            <p className="mt-2 text-green-700">
              Abgeschlossen am {formatDate(request.completed_at)}
            </p>
          )}
        </div>
      )}

      {/* Anfrage-Details */}
      <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="font-medium text-gray-500">Name</dt>
          <dd className="text-gray-900">{request.submitter_name}</dd>

          <dt className="font-medium text-gray-500">E-Mail</dt>
          <dd className="text-gray-900">{request.submitter_email}</dd>

          {request.birth_date && (
            <>
              <dt className="font-medium text-gray-500">Geburtsdatum</dt>
              <dd className="text-gray-900">
                {request.birth_date.split("-").reverse().join(".")}
              </dd>
            </>
          )}

          <dt className="font-medium text-gray-500">Eingegangen</dt>
          <dd className="text-gray-900">{formatDate(request.createdAt)}</dd>

          <dt className="font-medium text-gray-500">Status</dt>
          <dd>
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadgeClass(request.status)}`}
            >
              {STATUS_LABEL[request.status] ?? request.status}
            </span>
          </dd>

          <dt className="font-medium text-gray-500">Patientenangabe</dt>
          <dd className="text-gray-900">
            {PATIENT_RELATIONSHIP_LABEL[request.patient_relationship ?? ""] ?? "Nicht angegeben"}
          </dd>

          <dt className="font-medium text-gray-500">Praxisentscheidung</dt>
          <dd className="text-gray-900">
            {request.new_patient_exception_confirmed_at
              ? "Versand ohne Patientennummer freigegeben"
              : "Versand ohne Patientennummer nicht freigegeben"}
          </dd>

          <dt className="font-medium text-gray-500">Weg</dt>
          <dd className="text-gray-900">
            {REQUEST_INTENT_LABEL[request.request_intent ?? ""] ?? "Nicht angegeben"}
          </dd>

          {(request.request_intent === "existing_appointment" || request.request_intent === "appointment_request") && (
            <>
              <dt className="font-medium text-gray-500">
                {request.request_intent === "appointment_request" ? "Terminanliegen" : "Termin-Grund"}
              </dt>
              <dd className="whitespace-pre-wrap text-gray-900">
                {request.concern_text || "Nicht angegeben"}
              </dd>
            </>
          )}

          {Array.isArray(request.requested_topics) &&
            request.requested_topics.length > 0 && (
              <>
                <dt className="font-medium text-gray-500">Angefragte Anliegen</dt>
                <dd className="text-gray-900">
                  {(request.requested_topics as string[])
                    .map(topicLabel)
                    .join(", ")}
                </dd>
              </>
            )}
        </dl>
      </div>

      {/* Interaktives Formular (deaktiviert wenn versendet oder abgelehnt) */}
      <DigitalRequestDetailClient
        requestId={request.id}
        initialPatientReference={request.patient_reference ?? null}
        initialPatientRelationship={request.patient_relationship ?? null}
        initialNewPatientExceptionConfirmed={
          request.new_patient_exception_confirmed_at != null
        }
        initialSelectedBlockIds={savedBlockIds}
        blocks={blocks}
        isSent={isSent}
        isClosed={isClosed}
        isRejected={isRejected}
        initialCompletionMessage={isClosed ? request.completion_message ?? null : null}
        canDelete={!isSent && !isClosed}
        practiceConfirmationSlots={buildPracticeConfirmationSlots(
          request.owner_practice ?? {},
        )}
      />
    </main>
  );
}
