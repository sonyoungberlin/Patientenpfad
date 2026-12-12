/**
 * Tests für den "PDF heruntergeladen"-Marker.
 *
 * Prüft:
 * 1. Die PDF-Route setzt `pdf_downloaded_at` beim ersten erfolgreichen
 *    Download und genau diese Spalte (kein silent write auf andere Felder).
 * 2. Bereits markierte Sessions werden nicht erneut beschrieben.
 * 3. Soft-Deleted Sessions liefern weiterhin 404 und schreiben nichts.
 * 4. `QuestionnaireCard` zeigt je nach Marker den richtigen Button-Text und
 *    den dezenten Status-Hinweis.
 */

import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

jest.mock("@/lib/auth", () => ({
  getSessionAccount: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));

jest.mock(
  "@/components/questionnaire/MedicalRecordNoteCopyButton",
  () =>
    function MockCopyButton() {
      return null;
    },
);

jest.mock(
  "@/components/questionnaire/QuestionnaireDeleteButton",
  () =>
    function MockDeleteButton() {
      return null;
    },
);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    patientQuestionnaireSession: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import { getSessionAccount } from "@/lib/auth";
import { GET as PdfRoute } from "@/app/api/questionnaire/[id]/pdf/route";
import QuestionnaireCard from "@/components/questionnaire/QuestionnaireCard";
import { QUESTIONNAIRE_EXPORT_FINALITY_FILTER } from "@/lib/questionnaire/exportFinality";

type PrismaMock = {
  patientQuestionnaireSession: {
    findUnique: jest.Mock;
    updateMany: jest.Mock;
  };
};
const pm = prisma as unknown as PrismaMock;
const getAcc = getSessionAccount as jest.Mock;

const PRACTICE_A = {
  id: "p-A",
  name: "Praxis A",
  slug: "praxis-a",
  is_approved: true,
  inquiry_assistant_enabled: false,
  patient_communication_enabled: true,
  website_forms_enabled: true,
};

const ACCOUNT_OWNER = {
  id: "acc-A1",
  email: "owner@example.com",
  is_approved: true,
  is_admin: false,
  inquiry_assistant_enabled: false,
  patient_communication_enabled: true,
  website_forms_enabled: true,
  current_practice: PRACTICE_A,
};

function pdfReq(id = "sess-1") {
  return new NextRequest(`http://localhost/api/questionnaire/${id}/pdf`, {
    method: "GET",
  });
}

const baseSession = {
  id: "sess-1",
  owner_account_id: "acc-A1",
  owner_practice_id: "p-A",
  status: "completed",
  patient_reference: null,
  submitted_at: new Date("2026-05-04T10:00:00Z"),
  submitted_by: "patient",
  selected_block_ids: ["KONTAKT"],
  deduplicated_questions: [],
  answers: {},
  deleted_at: null,
  context: "patient",
};

beforeEach(() => {
  getAcc.mockReset();
  pm.patientQuestionnaireSession.findUnique.mockReset();
  pm.patientQuestionnaireSession.updateMany.mockReset();
});

describe("GET /api/questionnaire/[id]/pdf — pdf_downloaded_at Marker", () => {
  it("setzt pdf_downloaded_at beim ersten Download und schreibt nur diese Spalte", async () => {
    getAcc.mockResolvedValue(ACCOUNT_OWNER);
    pm.patientQuestionnaireSession.findUnique.mockResolvedValue({
      ...baseSession,
      pdf_downloaded_at: null,
    });
    pm.patientQuestionnaireSession.updateMany.mockResolvedValue({ count: 1 });

    const res = await PdfRoute(pdfReq(), { params: Promise.resolve({ id: "sess-1" }) });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/pdf");
    expect(pm.patientQuestionnaireSession.updateMany).toHaveBeenCalledTimes(1);
    const call = pm.patientQuestionnaireSession.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({
      id: "sess-1",
      AND: [QUESTIONNAIRE_EXPORT_FINALITY_FILTER],
    });
    expect(call.data.pdf_downloaded_at).toBeInstanceOf(Date);
    // Es darf keine andere Spalte mitgeschrieben werden, insbesondere kein
    // GDT-Claim durch einen späteren manuellen PDF-Download.
    expect(Object.keys(call.data)).toEqual(["pdf_downloaded_at"]);
    expect(call.data).not.toHaveProperty("gdt_download_claimed_at");
  });

  it("schreibt nicht erneut, wenn pdf_downloaded_at bereits gesetzt ist", async () => {
    getAcc.mockResolvedValue(ACCOUNT_OWNER);
    pm.patientQuestionnaireSession.findUnique.mockResolvedValue({
      ...baseSession,
      pdf_downloaded_at: new Date("2026-05-01T08:00:00Z"),
    });

    const res = await PdfRoute(pdfReq(), { params: Promise.resolve({ id: "sess-1" }) });

    expect(res.status).toBe(200);
    expect(pm.patientQuestionnaireSession.updateMany).not.toHaveBeenCalled();
  });

  it("Soft-Deleted Session → 404 und schreibt pdf_downloaded_at NICHT", async () => {
    getAcc.mockResolvedValue(ACCOUNT_OWNER);
    pm.patientQuestionnaireSession.findUnique.mockResolvedValue({
      ...baseSession,
      pdf_downloaded_at: null,
      deleted_at: new Date("2026-05-04T09:00:00Z"),
    });

    const res = await PdfRoute(pdfReq(), { params: Promise.resolve({ id: "sess-1" }) });

    expect(res.status).toBe(404);
    expect(pm.patientQuestionnaireSession.updateMany).not.toHaveBeenCalled();
  });

  it("Antwort wird auch zurückgegeben, wenn der Marker-Update fehlschlägt", async () => {
    getAcc.mockResolvedValue(ACCOUNT_OWNER);
    pm.patientQuestionnaireSession.findUnique.mockResolvedValue({
      ...baseSession,
      pdf_downloaded_at: null,
    });
    pm.patientQuestionnaireSession.updateMany.mockRejectedValue(new Error("DB hiccup"));
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    const res = await PdfRoute(pdfReq(), { params: Promise.resolve({ id: "sess-1" }) });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/pdf");
    expect(pm.patientQuestionnaireSession.updateMany).toHaveBeenCalledTimes(1);
    errSpy.mockRestore();
  });
});

describe("QuestionnaireCard — PDF-Status-Anzeige", () => {
  const baseProps = {
    id: "sess-1",
    displayedAt: new Date("2026-05-04T10:00:00Z"),
    patientReference: "Max Mustermann",
    blockLabels: "Kontakt",
    displayStatus: "completed",
    statusLabel: "Abgeschlossen",
    submittedBy: "patient",
    questions: [],
    answers: null,
    noteText: "",
  };
  const unassignedProps = { ...baseProps, patientReference: null };

  it('zeigt "PDF herunterladen" und keinen Status-Hinweis, wenn pdfDownloadedAt null', () => {
    const html = renderToStaticMarkup(
      QuestionnaireCard({ ...unassignedProps, pdfDownloadedAt: null }),
    );
    expect(html).toContain(">PDF herunterladen<");
    expect(html).not.toContain("PDF erneut herunterladen");
    expect(html).not.toContain("PDF heruntergeladen");
    expect(html).toContain('data-q-pdf-downloaded="false"');
  });

  it("kennzeichnet interne Karten-PDFs als vollständige Dokumentation", () => {
    const html = renderToStaticMarkup(QuestionnaireCard({
      ...unassignedProps,
      sessionKind: "internal_documentation",
    }));
    expect(html).toContain('<details data-q-advanced-exports="sess-1">');
    expect(html).toContain("Vollständige Dokumentation als PDF herunterladen");
    expect(html).toContain("Vollständige Dokumentation als XML herunterladen");
    expect(html).toContain("Standard-GDT-Systemvermerk herunterladen");
  });

  it('zeigt "PDF erneut herunterladen" + Häkchen-Hinweis, wenn pdfDownloadedAt gesetzt', () => {
    const html = renderToStaticMarkup(
      QuestionnaireCard({
        ...unassignedProps,
        pdfDownloadedAt: new Date("2026-05-04T10:00:00Z"),
      }),
    );
    expect(html).toContain("PDF erneut herunterladen");
    expect(html).toContain("✓ PDF heruntergeladen");
    expect(html).toContain('data-q-pdf-downloaded="true"');
  });

  it("zeigt PDF-Block gar nicht, wenn nicht completed (auch mit gesetztem Marker)", () => {
    const html = renderToStaticMarkup(
      QuestionnaireCard({
        ...baseProps,
        displayStatus: "pending",
        pdfDownloadedAt: new Date("2026-05-04T10:00:00Z"),
      }),
    );
    expect(html).not.toContain("PDF herunterladen");
    expect(html).not.toContain("PDF erneut herunterladen");
    expect(html).not.toContain("PDF heruntergeladen");
  });

  it("blendet PDF für einen fachlich noch nicht finalen Check-in aus", () => {
    const html = renderToStaticMarkup(
      QuestionnaireCard({ ...baseProps, exportFinal: false }),
    );
    expect(html).not.toContain("PDF herunterladen");
  });

  it("zeigt Patient zuordnen nur für nicht zugeordnete Website-Submissions", () => {
    const websiteHtml = renderToStaticMarkup(
      QuestionnaireCard({ ...baseProps, patientReference: null, source: "website" }),
    );
    expect(websiteHtml).toContain("Patient zuordnen");
    expect(websiteHtml).toContain('data-q-assign="sess-1"');

    const internalHtml = renderToStaticMarkup(
      QuestionnaireCard({ ...baseProps, patientReference: null, source: "internal_link" }),
    );
    expect(internalHtml).not.toContain("Patient zuordnen");

    const assignedHtml = renderToStaticMarkup(
      QuestionnaireCard({ ...baseProps, source: "website" }),
    );
    expect(assignedHtml).not.toContain("Patient zuordnen");
  });

  it("zeigt Kiosk-Handoff-Aktionen erst nach der Patientenzuordnung", () => {
    const unassignedHtml = renderToStaticMarkup(QuestionnaireCard({
      ...baseProps,
      patientReference: null,
      source: "kiosk_direct",
      kioskHandoffStatus: "waiting",
    }));
    expect(unassignedHtml).toContain("Patient zuordnen");
    expect(unassignedHtml).not.toContain("Check-in abschließen");
    expect(unassignedHtml).not.toContain("Fragebogen auswählen");

    const assignedHtml = renderToStaticMarkup(QuestionnaireCard({
      ...baseProps,
      source: "kiosk_direct",
      kioskHandoffStatus: "waiting",
    }));
    expect(assignedHtml).not.toContain("Patient zuordnen");
    expect(assignedHtml).toContain("Check-in abschließen");
    expect(assignedHtml).toContain("Fragebogen auswählen");
  });
});
