jest.mock("@/lib/prisma", () => ({
  prisma: {
    questionnaireArtifactDelivery: {
      findMany: jest.fn(),
    },
    patientQuestionnaireSession: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));
jest.mock("@/lib/questionnaire/pdfRenderer", () => ({
  buildQuestionnairePdfBytes: jest.fn(),
}));
jest.mock("@/lib/questionnaire/internalDocumentationArtifacts", () => ({
  buildInternalDocumentationPdfArtifact: jest.fn(),
  buildInternalDocumentationXmlArtifact: jest.fn(),
  buildInternalDocumentationGdtArtifact: jest.fn(),
  resolveInternalDocumentationLetterOutputs: jest.fn(() => ({
    activatedVariantIds: [],
    outputs: [],
  })),
}));
jest.mock("@/lib/questionnaire/questionnaireExportService", () => ({
  resolveQuestionnairePdfOptions: jest.fn(() => ({ title: "Fragebogen" })),
  resolveQuestionnaireGdtExport: jest.fn(),
}));

import { prisma } from "@/lib/prisma";
import { buildQuestionnairePdfBytes } from "@/lib/questionnaire/pdfRenderer";
import {
  buildInternalDocumentationGdtArtifact,
  buildInternalDocumentationPdfArtifact,
  buildInternalDocumentationXmlArtifact,
  resolveInternalDocumentationLetterOutputs,
} from "@/lib/questionnaire/internalDocumentationArtifacts";
import { resolveQuestionnaireGdtExport } from "@/lib/questionnaire/questionnaireExportService";
import { selectNextAutoDownloadArtifactForDelivery } from "@/lib/questionnaire/autoDownloadArtifactSelector";
import { QUESTIONNAIRE_EXPORT_FINALITY_FILTER } from "@/lib/questionnaire/exportFinality";

const sessions = prisma.patientQuestionnaireSession as unknown as {
  findFirst: jest.Mock;
  findMany: jest.Mock;
  updateMany: jest.Mock;
};
const deliveries = prisma.questionnaireArtifactDelivery as unknown as {
  findMany: jest.Mock;
};
const buildPdf = buildQuestionnairePdfBytes as jest.Mock;
const buildInternalPdf = buildInternalDocumentationPdfArtifact as jest.Mock;
const buildInternalXml = buildInternalDocumentationXmlArtifact as jest.Mock;
const buildInternalGdt = buildInternalDocumentationGdtArtifact as jest.Mock;
const resolveGdt = resolveQuestionnaireGdtExport as jest.Mock;
const resolveLetterOutputs = resolveInternalDocumentationLetterOutputs as jest.Mock;

const PATIENT_SESSION = {
  id: "patient-1",
  patient_reference: "4711",
  submitted_at: new Date("2026-09-13T10:00:00.000Z"),
  submitted_by: "patient",
  selected_block_ids: [],
  deduplicated_questions: [],
  frozen_blocks: null,
  answers: {},
  source: "internal_link",
  session_kind: "patient_communication",
  internal_workflow_id: null,
  auto_pdf_download_claimed_at: null,
  gdt_download_claimed_at: null,
  practice_form: null,
};
const INTERNAL_SESSION = {
  ...PATIENT_SESSION,
  id: "internal-1",
  submitted_by: "practice",
  source: "practice_direct",
  session_kind: "internal_documentation",
  auto_xml_download_claimed_at: null,
};

function artifact(extension: "pdf" | "xml" | "gdt") {
  return {
    bytes: new Uint8Array([extension.charCodeAt(0)]),
    filename: `artefakt.${extension}`,
    mimeType: extension === "pdf"
      ? "application/pdf"
      : extension === "xml"
        ? "application/xml; charset=utf-8"
        : "application/octet-stream",
  };
}

beforeEach(() => {
  sessions.findFirst.mockReset().mockResolvedValue(null);
  sessions.findMany.mockReset().mockResolvedValue([]);
  sessions.updateMany.mockReset();
  sessions.updateMany.mockResolvedValue({ count: 1 });
  deliveries.findMany.mockReset().mockResolvedValue([]);
  buildPdf.mockReset().mockResolvedValue(artifact("pdf"));
  buildInternalPdf.mockReset().mockResolvedValue(artifact("pdf"));
  buildInternalXml.mockReset().mockReturnValue(artifact("xml"));
  buildInternalGdt.mockReset().mockReturnValue(artifact("gdt"));
  resolveGdt.mockReset().mockReturnValue(null);
  resolveLetterOutputs.mockReset().mockReturnValue({
    activatedVariantIds: [],
    configuredVariantIds: [],
    outputs: [],
  });
});

it("verwendet für interne Dokumentation dieselbe Reihenfolge PDF, XML, GDT", async () => {
  const claimedAt = new Date();
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([INTERNAL_SESSION])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ ...INTERNAL_SESSION, auto_pdf_download_claimed_at: claimedAt }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{
      ...INTERNAL_SESSION,
      auto_pdf_download_claimed_at: claimedAt,
      auto_xml_download_claimed_at: claimedAt,
    }]);
  const accepted: string[] = [];
  const accept = jest.fn(async (candidate) => {
    accepted.push(candidate.artifactType);
    return true;
  });

  await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept });
  await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept });
  await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept });

  expect(accepted).toEqual(["PDF", "XML", "GDT"]);
});

it("liefert genau eine Standard-XML für eine alte Vorlage ohne aktivierte Varianten", async () => {
  const session = {
    ...INTERNAL_SESSION,
    frozen_blocks: {
      schemaVersion: 2,
      metadata: {},
      blocks: [],
    },
    auto_pdf_download_claimed_at: new Date(),
    gdt_download_claimed_at: new Date(),
  };
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session]);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept: jest.fn().mockResolvedValue(true),
  });

  expect(result).toEqual(expect.objectContaining({
    sessionId: "internal-1",
    artifactType: "XML",
  }));
  expect(result).not.toHaveProperty("outputVariantId");
  expect(buildInternalXml).toHaveBeenCalledTimes(1);
  expect(buildInternalXml).toHaveBeenCalledWith(expect.objectContaining({
    id: "internal-1",
  }));
});

it("überspringt Legacy-GDT, bietet aber PDF und XML an", async () => {
  const claimedAt = new Date();
  buildInternalGdt.mockReturnValue(null);
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ ...INTERNAL_SESSION, patient_reference: "PAT-ALT" }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{
      ...INTERNAL_SESSION,
      patient_reference: "PAT-ALT",
      auto_pdf_download_claimed_at: claimedAt,
    }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{
      ...INTERNAL_SESSION,
      patient_reference: "PAT-ALT",
      auto_pdf_download_claimed_at: claimedAt,
      auto_xml_download_claimed_at: claimedAt,
    }])
    .mockResolvedValueOnce([]);
  const accepted: string[] = [];
  const accept = jest.fn(async (candidate) => {
    accepted.push(candidate.artifactType);
    return true;
  });

  expect(await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept })).not.toBeNull();
  expect(await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept })).not.toBeNull();
  expect(await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept })).toBeNull();
  expect(accepted).toEqual(["PDF", "XML"]);
});

it("liefert aktivierte Briefvarianten einzeln und unterdrückt die Standard-XML", async () => {
  const session = {
    ...INTERNAL_SESSION,
    frozen_blocks: {
      schemaVersion: 2,
      metadata: { outputVariantIds: ["patientenbrief", "facharztbrief"] },
      blocks: [],
    },
    auto_pdf_download_claimed_at: new Date(),
    gdt_download_claimed_at: new Date(),
  };
  resolveLetterOutputs.mockReturnValue({
    activatedVariantIds: ["patientenbrief", "facharztbrief"],
    configuredVariantIds: ["patientenbrief", "facharztbrief"],
    outputs: [
      { id: "patientenbrief", noteText: "Patienteninhalt" },
      { id: "facharztbrief", noteText: "Facharztinhalt" },
    ],
  });
  buildInternalXml.mockImplementation((_session, outputVariantId) => ({
    ...artifact("xml"),
    filename: `bericht-${outputVariantId}.xml`,
  }));
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session]);
  deliveries.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ artifact_type: "XML_PATIENTENBRIEF" }])
    .mockResolvedValueOnce([
      { artifact_type: "XML_PATIENTENBRIEF" },
      { artifact_type: "XML_FACHARZTBRIEF" },
    ])
    .mockResolvedValueOnce([
      { artifact_type: "XML_PATIENTENBRIEF" },
      { artifact_type: "XML_FACHARZTBRIEF" },
    ]);
  const accepted: Array<{ outputVariantId?: string; filename: string }> = [];
  const accept = jest.fn(async (candidate) => {
    accepted.push({
      outputVariantId: candidate.outputVariantId,
      filename: candidate.artifact.filename,
    });
    return true;
  });

  await expect(selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept }))
    .resolves.toEqual(expect.objectContaining({
      artifactType: "XML",
      outputVariantId: "patientenbrief",
    }));
  await expect(selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept }))
    .resolves.toEqual(expect.objectContaining({
      artifactType: "XML",
      outputVariantId: "facharztbrief",
    }));
  await expect(selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept }))
    .resolves.toBeNull();

  expect(accepted).toEqual([
    { outputVariantId: "patientenbrief", filename: "bericht-patientenbrief.xml" },
    { outputVariantId: "facharztbrief", filename: "bericht-facharztbrief.xml" },
  ]);
  expect(buildInternalXml).toHaveBeenCalledTimes(2);
  expect(sessions.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: { auto_xml_download_claimed_at: expect.any(Date) },
  }));
});

it("liefert genau eine Varianten-XML, wenn nur ein Brieftext konfiguriert ist", async () => {
  const session = {
    ...INTERNAL_SESSION,
    frozen_blocks: {
      schemaVersion: 2,
      metadata: { outputVariantIds: ["patientenbrief", "facharztbrief"] },
      blocks: [],
    },
    auto_pdf_download_claimed_at: new Date(),
    gdt_download_claimed_at: new Date(),
  };
  resolveLetterOutputs.mockReturnValue({
    activatedVariantIds: ["patientenbrief", "facharztbrief"],
    configuredVariantIds: ["patientenbrief"],
    outputs: [{ id: "patientenbrief", noteText: "Patienteninhalt" }],
  });
  buildInternalXml.mockImplementation((_session, outputVariantId) => ({
    ...artifact("xml"),
    filename: `bericht-${outputVariantId}.xml`,
  }));
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session]);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept: jest.fn().mockResolvedValue(true),
  });

  expect(result).toEqual(expect.objectContaining({
    artifactType: "XML",
    outputVariantId: "patientenbrief",
    artifact: expect.objectContaining({ filename: "bericht-patientenbrief.xml" }),
  }));
  expect(buildInternalXml).toHaveBeenCalledTimes(1);
});

it("liefert Standard-XML bei aktivierter, aber nicht konfigurierter Patientenbrief-Variante", async () => {
  const session = {
    ...INTERNAL_SESSION,
    frozen_blocks: {
      schemaVersion: 2,
      metadata: { outputVariantIds: ["patientenbrief"] },
      blocks: [],
    },
    auto_pdf_download_claimed_at: new Date(),
    gdt_download_claimed_at: new Date(),
  };
  resolveLetterOutputs.mockReturnValue({
    activatedVariantIds: ["patientenbrief"],
    configuredVariantIds: [],
    outputs: [],
  });
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session]);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept: jest.fn().mockResolvedValue(true),
  });

  expect(result).toEqual(expect.objectContaining({
    sessionId: "internal-1",
    artifactType: "XML",
  }));
  expect(result).not.toHaveProperty("outputVariantId");
  expect(buildInternalXml).toHaveBeenCalledWith(expect.objectContaining({
    id: "internal-1",
  }));
});

it("markiert leere aktivierte Briefvarianten als erledigt, ohne Standard-XML zu erzeugen", async () => {
  const session = {
    ...INTERNAL_SESSION,
    frozen_blocks: {
      schemaVersion: 2,
      metadata: { outputVariantIds: ["patientenbrief"] },
      blocks: [],
    },
    auto_pdf_download_claimed_at: new Date(),
    gdt_download_claimed_at: new Date(),
  };
  resolveLetterOutputs.mockReturnValue({
    activatedVariantIds: ["patientenbrief"],
    configuredVariantIds: ["patientenbrief"],
    outputs: [],
  });
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([session]);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept: jest.fn().mockResolvedValue(true),
  });

  expect(result).toBeNull();
  expect(buildInternalXml).not.toHaveBeenCalled();
  const claim = sessions.updateMany.mock.calls[0][0];
  expect(claim.where.AND).toContainEqual(expect.objectContaining({
    id: "internal-1",
    auto_xml_download_claimed_at: null,
  }));
  expect(claim.data).toEqual({ auto_xml_download_claimed_at: expect.any(Date) });
});

it("bietet Patientenfragebögen ausschließlich als PDF und danach GDT an", async () => {
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([PATIENT_SESSION])
    .mockResolvedValueOnce([{ ...PATIENT_SESSION, auto_pdf_download_claimed_at: new Date() }]);
  resolveGdt.mockReturnValue({
    patientReference: "4711",
    documentationText: "Versicherungsdaten",
    filename: "fragebogen.gdt",
  });
  const accepted: string[] = [];
  const accept = jest.fn(async (candidate) => {
    accepted.push(candidate.artifactType);
    return true;
  });

  await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept });
  await selectNextAutoDownloadArtifactForDelivery({ practiceId: "practice-1", accept });

  expect(accepted).toEqual(["PDF", "GDT"]);
  expect(accepted).not.toContain("XML");
});

it.each([
  ["neuen Patientenfragebogen", {
    source: "practice_direct",
    inquiry_session_id: null,
    createdAt: new Date("2026-09-13T09:55:00.000Z"),
  }],
  ["Kiosk-Check-in", {
    source: "kiosk_direct",
    inquiry_session_id: null,
    selected_block_ids: ["KONTAKT", "CHECK_IN"],
    createdAt: new Date("2026-09-13T09:56:00.000Z"),
  }],
  ["Antwort auf angeforderten Fragebogen", {
    source: "internal_link",
    inquiry_session_id: "inquiry-current",
    createdAt: new Date("2026-09-13T09:00:00.000Z"),
  }],
  ["Antwort auf alte Anfrage", {
    source: "internal_link",
    inquiry_session_id: "inquiry-old",
    createdAt: new Date("2026-01-15T09:00:00.000Z"),
  }],
  ["Antwort über Einmal-Link", {
    source: "internal_link",
    inquiry_session_id: null,
    createdAt: new Date("2026-09-13T09:00:00.000Z"),
  }],
])("liefert %s nativ als PDF", async (_, variant) => {
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ ...PATIENT_SESSION, ...variant }]);
  const accept = jest.fn().mockResolvedValue(true);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept,
  });

  expect(result).toEqual(expect.objectContaining({
    sessionId: "patient-1",
    artifactType: "PDF",
  }));
  expect(accept).toHaveBeenCalledTimes(1);
  const patientQuery = sessions.findMany.mock.calls[2][0];
  expect(patientQuery.where.AND).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ submitted_at: expect.anything() }),
  ]));
  expect(patientQuery.where.AND).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ createdAt: expect.anything() }),
  ]));
});

it.each([
  ["Website-Formular", { source: "website", practice_form: { title: "Anamnese" } }],
  ["Digital-Request-Follow-up", { source: "digital_request_follow_up" }],
])("liefert %s ohne Patientenreferenz nicht als PDF", async (_, variant) => {
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([]);
  const accept = jest.fn().mockResolvedValue(true);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept,
  });

  expect(result).toBeNull();
  expect(accept).not.toHaveBeenCalled();
  const patientQuery = sessions.findMany.mock.calls[2][0];
  expect(patientQuery.where.AND).toEqual(expect.arrayContaining([
    { patient_reference: { not: null } },
  ]));
  expect(variant).toBeDefined();
});

it("liefert Website- und Digital-Request-Sessions nach Zuordnung als PDF", async () => {
  const variants = [
    { source: "website", practice_form: { title: "Anamnese" } },
    { source: "digital_request_follow_up", practice_form: null },
  ];
  for (const variant of variants) {
    sessions.findMany
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...PATIENT_SESSION, ...variant }]);
    const accept = jest.fn().mockResolvedValue(true);

    await expect(selectNextAutoDownloadArtifactForDelivery({
      practiceId: "practice-1",
      accept,
    })).resolves.toEqual(expect.objectContaining({ artifactType: "PDF" }));
  }
});

it("setzt bei Buildfehler keinen Lease für das fehlgeschlagene Artefakt", async () => {
  buildInternalPdf.mockRejectedValue(new Error("render failed"));
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([INTERNAL_SESSION]);
  const accept = jest.fn().mockResolvedValue(true);
  const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept,
  });

  expect(result?.artifactType).toBe("XML");
  expect(accept).toHaveBeenCalledTimes(1);
  expect(accept.mock.calls[0][0].artifactType).toBe("XML");
  errorSpy.mockRestore();
});

it("lässt bei belegter interner PDF nicht XML derselben Session vorbeiziehen", async () => {
  sessions.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      INTERNAL_SESSION,
      { ...INTERNAL_SESSION, id: "internal-2" },
    ]);
  const accept = jest.fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);

  const result = await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept,
  });

  expect(result?.sessionId).toBe("internal-2");
  expect(accept.mock.calls.map(([candidate]) => [
    candidate.sessionId,
    candidate.artifactType,
  ])).toEqual([
    ["internal-1", "PDF"],
    ["internal-2", "PDF"],
  ]);
});

it("prüft nur Sessions der authentifizierten Praxis", async () => {
  await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept: jest.fn().mockResolvedValue(true),
  });

  for (const [query] of sessions.findMany.mock.calls) {
    expect(query.where.AND).toEqual(expect.arrayContaining([
      { owner_practice_id: "practice-1" },
      { context: "patient" },
      QUESTIONNAIRE_EXPORT_FINALITY_FILTER,
    ]));
  }
});

it("schließt Bewerber- und Office-Fragebögen über den positiven Patientenkontext aus", async () => {
  await selectNextAutoDownloadArtifactForDelivery({
    practiceId: "practice-1",
    accept: jest.fn().mockResolvedValue(true),
  });

  for (const [query] of sessions.findMany.mock.calls) {
    expect(query.where.AND).toContainEqual({ context: "patient" });
    expect(query.where.AND).not.toContainEqual({ context: { not: "office" } });
  }
});
