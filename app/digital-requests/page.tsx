/**
 * Phase A: Interne Praxis-Übersicht für Digitale Anfragen.
 *
 * Zugriff: dedizierter Digital-Request-Work-Guard einschließlich INBOX_ONLY.
 *
 * Zeigt maximal 100 Anfragen (neuste zuerst), jeweils mit:
 * Name, Eingang, Status-Badge, Anliegen-Auszug (max. 20 Zeichen).
 *
 * Phase A: Kein „Bearbeiten"-Button, kein Pagination.
 */

import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireDigitalRequestWorkAccessFromCookies } from "@/lib/authz";
import { getOwnershipFilter } from "@/lib/digitalRequests/practiceScope";
import { topicLabel } from "@/lib/digitalRequests/topics";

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
  new_patient: "Neupatient/in",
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

function formatConcernPreview(value: string): string {
  const trimmed = value.trim();
  return trimmed.length > 20 ? `${trimmed.slice(0, 20)}…` : trimmed;
}

export default async function DigitalRequestsPage() {
  const account = await requireDigitalRequestWorkAccessFromCookies();
  if (!account) {
    redirect("/");
  }

  const requests = await prisma.digitalRequest.findMany({
    where: {
      ...getOwnershipFilter(account),
      request_type: "patient",
      status: { in: ["new", "in_review"] },
      deleted_at: null,
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      createdAt: true,
      submitter_name: true,
      status: true,
      requested_topics: true,
      patient_relationship: true,
      request_intent: true,
      concern_text: true,
    },
  });

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Digitale Anfragen</h1>

      {requests.length === 0 ? (
        <p className="text-sm text-gray-500">
          Keine offenen Anfragen.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="pb-2 pr-4 font-medium">Name</th>
                <th className="pb-2 pr-4 font-medium">Eingegangen</th>
                <th className="pb-2 pr-4 font-medium">Status</th>
                <th className="pb-2 pr-4 font-medium">Patientenangabe</th>
                <th className="pb-2 pr-4 font-medium">Weg / Grund</th>
                <th className="pb-2 pr-4 font-medium">Anliegen</th>
                <th className="pb-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {requests.map((req) => (
                <tr key={req.id} className="border-b last:border-0">
                  <td className="py-3 pr-4 font-medium">
                    {req.submitter_name}
                  </td>
                  <td className="py-3 pr-4 text-gray-500">
                    {formatDate(req.createdAt)}
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadgeClass(req.status)}`}
                    >
                      {STATUS_LABEL[req.status] ?? req.status}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-gray-600">
                    {PATIENT_RELATIONSHIP_LABEL[req.patient_relationship ?? ""] ?? "Nicht angegeben"}
                  </td>
                  <td className="py-3 pr-4 text-gray-600">
                    {REQUEST_INTENT_LABEL[req.request_intent ?? ""] ?? "Nicht angegeben"}
                    {(req.request_intent === "existing_appointment" || req.request_intent === "appointment_request") && req.concern_text?.trim()
                      ? `: ${formatConcernPreview(req.concern_text)}`
                      : null}
                  </td>
                  <td className="py-3 pr-4 text-gray-600">
                    {Array.isArray(req.requested_topics) && req.requested_topics.length > 0
                      ? (req.requested_topics as string[]).map(topicLabel).join(", ")
                      : <span className="text-gray-400">–</span>}
                  </td>
                  <td className="py-3">
                    <Link
                      href={`/digital-requests/${req.id}`}
                      className="text-sm text-blue-600 hover:underline"
                    >
                      Bearbeiten
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
