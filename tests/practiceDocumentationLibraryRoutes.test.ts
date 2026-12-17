import { NextRequest, NextResponse } from "next/server";

jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: jest.fn(),
    practiceDocumentationBlock: {
      create: jest.fn(),
      deleteMany: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    practiceDocumentationTemplate: { findFirst: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
    patientQuestionnaireSession: { findMany: jest.fn() },
  },
}));

import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/practice/documentation-library/route";
import { DELETE, PATCH, POST as duplicateBlock } from "@/app/api/practice/documentation-library/[id]/route";
import { PUT as updateFunctionalSupport } from "@/app/api/practice/documentation-library/functional-support/route";
import {
  GET as previewSharedBlocks,
  POST as detachSharedBlocks,
} from "@/app/api/practice/documentation-templates/[id]/detach-shared-blocks/route";
import {
  buildPracticeDocumentationBlockDefinition,
  removePracticeDocumentationOption,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";

const requireRole = requirePracticeRole as jest.Mock;
const blockDb = prisma.practiceDocumentationBlock as unknown as {
  create: jest.Mock;
  deleteMany: jest.Mock;
  findFirst: jest.Mock;
  findMany: jest.Mock;
  updateMany: jest.Mock;
};
const templateDb = prisma.practiceDocumentationTemplate as unknown as {
  findFirst: jest.Mock;
  findMany: jest.Mock;
  updateMany: jest.Mock;
};
const transaction = prisma.$transaction as jest.Mock;
const sessionDb = prisma.patientQuestionnaireSession as unknown as { findMany: jest.Mock };

function request(path: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

const textBlock = { title: " Anamnese ", blockType: "text", text: " Freitext " };

describe("Praxis-Dokumentationsbibliothek API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireRole.mockResolvedValue({
      account: { current_practice: { id: "practice-1" } },
      error: null,
    });
    blockDb.create.mockResolvedValue({ id: "practice_block_1" });
    blockDb.findFirst.mockResolvedValue({
      id: "practice_block_1",
      practice_id: "practice-1",
      title: "Anamnese",
      block_type: "text",
      definition: {
        schemaVersion: 1,
        visibleType: "text",
        block: { id: "practice_block_1", label: "Anamnese", displayOrder: 0, questionIds: ["practice_question_1"] },
        questions: [{ id: "practice_question_1", text: "Freitext", type: "textarea", required: false }],
      },
    });
    blockDb.updateMany.mockResolvedValue({ count: 1 });
    blockDb.deleteMany.mockResolvedValue({ count: 1 });
    blockDb.findMany.mockResolvedValue([]);
    templateDb.findFirst.mockResolvedValue(null);
    templateDb.findMany.mockResolvedValue([]);
  });

  it("legt einen validierten Baustein ausschließlich in der authentifizierten Praxis an", async () => {
    const response = await POST(request("/api/practice/documentation-library", "POST", {
      ...textBlock,
      practiceId: "foreign-practice",
    }));

    expect(response.status).toBe(201);
    expect(blockDb.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        practice_id: "practice-1",
        title: "Anamnese",
        block_type: "text",
        definition: expect.objectContaining({ visibleType: "text" }),
      }),
    });
  });

  it("lässt den alten Beschriftungs-Request nicht ohne bestätigte Paketvorschau schreiben", async () => {
    const response = await updateFunctionalSupport(request("/api/practice/documentation-library/functional-support", "PUT"));
    expect(response.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("dupliziert einen Praxisbaustein mit neuer ID und verständlichem Titel", async () => {
    blockDb.findMany.mockResolvedValue([
      { title: "Anamnese" },
      { title: "Kopie von Anamnese" },
    ]);
    const response = await duplicateBlock(
      request("/api/practice/documentation-library/practice_block_1", "POST"),
      { params: Promise.resolve({ id: "practice_block_1" }) },
    );

    expect(response.status).toBe(201);
    expect(requireRole).toHaveBeenLastCalledWith(
      expect.anything(),
      ["OWNER", "ADMIN"],
    );
    const createCall = blockDb.create.mock.calls[0]![0];
    expect(createCall.data).toMatchObject({
      practice_id: "practice-1",
      title: "Kopie von Anamnese (2)",
      block_type: "text",
      definition: { block: { label: "Anamnese" } },
    });
    expect(createCall.data.id).not.toBe("practice_block_1");
    expect(createCall.data.definition.block.id).toBe(createCall.data.id);
    expect(createCall.data.definition.questions[0].id).not.toBe("practice_question_1");
    expect(blockDb.updateMany).not.toHaveBeenCalled();
    expect(templateDb.updateMany).not.toHaveBeenCalled();
  });

  it("liefert für fehlende oder praxisfremde Quellbausteine 404", async () => {
    blockDb.findFirst.mockResolvedValue(null);
    const response = await duplicateBlock(
      request("/api/practice/documentation-library/foreign-block", "POST"),
      { params: Promise.resolve({ id: "foreign-block" }) },
    );

    expect(response.status).toBe(404);
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(blockDb.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "foreign-block", practice_id: "practice-1" },
    }));
  });

  it("liefert eine benannte Vorschau der gemeinsam genutzten Praxisbausteine", async () => {
    const target = {
      id: "target-template",
      name: "Zielvorlage",
      block_layout: [{ blockId: "shared-block", section: 2, order: 0 }],
    };
    templateDb.findFirst.mockResolvedValue(target);
    templateDb.findMany.mockResolvedValue([target, {
      id: "other-template",
      block_layout: [{ blockId: "shared-block", section: 1, order: 0 }],
    }]);
    blockDb.findMany.mockResolvedValue([{ id: "shared-block", title: "Sorgen" }]);

    const response = await previewSharedBlocks(
      request("/api/practice/documentation-templates/target-template/detach-shared-blocks", "GET"),
      { params: Promise.resolve({ id: "target-template" }) },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      templateName: "Zielvorlage",
      blocks: [{ id: "shared-block", title: "Sorgen" }],
    });
    expect(templateDb.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "target-template", practice_id: "practice-1" },
    }));
  });

  it("führt den bestätigten Sammeltausch über den Praxis-API-Endpunkt aus", async () => {
    const target = {
      id: "target-template",
      block_layout: [{ blockId: "shared-block", section: 2, order: 0 }],
    };
    const other = { id: "other-template", block_layout: [{ blockId: "shared-block", section: 1, order: 0 }] };
    const sourceBlock = {
      id: "shared-block",
      title: "Sorgen",
      block_type: "text",
      definition: {
        schemaVersion: 1,
        visibleType: "text",
        block: { id: "shared-block", label: "Sorgen", displayOrder: 0, questionIds: ["shared-question"] },
        questions: [{ id: "shared-question", text: "Sorgen", type: "textarea", required: false }],
      },
      is_active: true,
    };
    const tx = {
      practiceDocumentationTemplate: {
        findFirst: jest.fn().mockResolvedValue(target),
        findMany: jest.fn().mockResolvedValue([target, other]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      practiceDocumentationBlock: {
        findMany: jest.fn().mockImplementation(({ where }: { where: { id?: { in: string[] } } }) =>
          where.id ? [sourceBlock] : [{ title: "Sorgen" }]),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => callback(tx));

    const response = await detachSharedBlocks(
      request("/api/practice/documentation-templates/target-template/detach-shared-blocks", "POST", {
        expectedBlockIds: ["shared-block"],
      }),
      { params: Promise.resolve({ id: "target-template" }) },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ ok: true, status: "detached", blocks: [
      { sourceId: "shared-block", sourceTitle: "Sorgen", copyTitle: "Kopie von Sorgen" },
    ] });
  });

  it("baut Auswahl, Zusatzfragen, showQuestion-Regeln und Segmente gemeinsam auf", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Leistungseinschränkung",
      blockType: "selection",
      options: [{
        value: "travel_unfit",
        label: "Reiseunfähig",
        documentationText: "Reiseunfähig",
        documentationSegments: [
          { kind: "text", text: "Vom " },
          { kind: "answerRef", fieldId: "from" },
          { kind: "text", text: " bis " },
          { kind: "answerRef", fieldId: "to" },
          { kind: "text", text: " reiseunfähig." },
        ],
      }, { value: "fit", label: "Reisefähig", documentationText: "Reisefähig" }],
      additionalFields: [
        { id: "from", label: "Von", type: "date", required: true, showForOptionValues: ["travel_unfit"] },
        { id: "to", label: "Bis", type: "date", required: true, showForOptionValues: ["travel_unfit"] },
      ],
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(definition.block.questionIds).toHaveLength(3);
    expect(definition.block.conditionalRules).toHaveLength(2);
    expect(definition.questions[0].options?.[0]).toMatchObject({
      documentationSegments: [
        { kind: "text", text: "Vom " },
        { kind: "answerRef", questionId: "from" },
        { kind: "text", text: " bis " },
        { kind: "answerRef", questionId: "to" },
        { kind: "text", text: " reiseunfähig." },
      ],
    });
  });

  it("entfernt eine Select-Option und erhält Reihenfolge und übrige Werte", () => {
    const result = removePracticeDocumentationOption({
      additionalFields: [{
        id: "source",
        label: "Quelle",
        type: "select",
        options: [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
          { value: "c", label: "C" },
        ],
      }],
    }, "source", "b");

    expect(result).toEqual({
      ok: true,
      value: {
        additionalFields: [{
          id: "source",
          label: "Quelle",
          type: "select",
          options: [{ value: "a", label: "A" }, { value: "c", label: "C" }],
        }],
      },
    });
  });

  it("entfernt eine primäre Select-Option ohne Zusatzfelder", () => {
    const result = removePracticeDocumentationOption({
      options: [
        { value: "first", label: "Erste", documentationText: "Erste" },
        { value: "second", label: "Zweite", documentationText: "Zweite" },
      ],
      additionalFields: [],
    }, "__primary", "first");

    expect(result).toMatchObject({
      ok: true,
      value: { options: [{ value: "second", label: "Zweite" }] },
    });
  });

  it("entfernt eine Multi-Select-Option und lässt keine leere Optionsliste zu", () => {
    const state = {
      additionalFields: [{
        id: "source",
        label: "Mehrfachauswahl",
        type: "multi_select" as const,
        options: [{ value: "a", label: "A" }, { value: "b", label: "B" }],
      }],
    };

    const removed = removePracticeDocumentationOption(state, "source", "a");
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(removed.value.additionalFields?.[0].options).toEqual([{ value: "b", label: "B" }]);
    expect(removePracticeDocumentationOption(state, "source", "a")).toMatchObject({
      ok: true,
      value: { additionalFields: [{ options: [{ value: "b", label: "B" }] }] },
    });
    expect(removePracticeDocumentationOption({
      additionalFields: [{ id: "source", label: "Mehrfachauswahl", type: "multi_select", options: [{ value: "a", label: "A" }] }],
    }, "source", "a")).toEqual({ ok: false, error: "Eine Auswahl benötigt mindestens eine Option." });
  });

  it("verhindert das Entfernen einer Option mit abhängiger Bedingung", () => {
    expect(removePracticeDocumentationOption({
      additionalFields: [
        { id: "source", label: "Quelle", type: "select", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] },
        { id: "dependent", label: "Weitere Angabe", type: "text", showForFieldId: "source", showForOptionValues: ["a"] },
      ],
    }, "source", "a")).toEqual({
      ok: false,
      error: "Die Option „a“ kann nicht entfernt werden, weil Zusatzangabe „Weitere Angabe“ davon abhängt.",
    });
  });

  it("verhindert das Entfernen einer Option mit bedingtem Ausgabesegment", () => {
    expect(removePracticeDocumentationOption({
      options: [
        { value: "a", label: "A", documentationText: "A" },
        { value: "b", label: "B", documentationText: "B" },
      ],
      additionalFields: [],
      documentationSegments: [{ kind: "conditional", fieldId: "__primary", optionValue: "a", segments: [{ kind: "text", text: "A gewählt" }] }],
    }, "__primary", "a")).toMatchObject({
      ok: false,
      error: expect.stringContaining("bedingte Ausgaberegel"),
    });
  });

  it("gibt Rollenfehler unverändert zurück", async () => {
    requireRole.mockResolvedValue({
      account: null,
      error: NextResponse.json({ ok: false }, { status: 403 }),
    });
    const response = await POST(request("/api/practice/documentation-library", "POST", textBlock));
    expect(response.status).toBe(403);
    expect(blockDb.create).not.toHaveBeenCalled();
  });

  it("bearbeitet nur innerhalb der aktuellen Praxis und bewahrt technische IDs", async () => {
    const response = await PATCH(
      request("/api/practice/documentation-library/practice_block_1", "PATCH", {
        title: "Anamnese neu",
        blockType: "text",
        text: "Freitext neu",
      }),
      { params: Promise.resolve({ id: "practice_block_1" }) },
    );

    expect(response.status).toBe(200);
    expect(blockDb.findFirst).toHaveBeenCalledWith({
      where: { id: "practice_block_1", practice_id: "practice-1" },
    });
    expect(blockDb.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "practice_block_1", practice_id: "practice-1" },
      data: expect.objectContaining({
        definition: expect.objectContaining({
          block: expect.objectContaining({ id: "practice_block_1" }),
          questions: [expect.objectContaining({ id: "practice_question_1" })],
        }),
      }),
    }));
  });

  it.each([
    "standard_finding-review_practice-1_findings",
    "standard_functional-support_practice-1_mobility",
  ])("weist Inhaltsänderungen an zentralen Systembausteinen (%s) ab", async (id) => {
    const response = await PATCH(
      request(`/api/practice/documentation-library/${id}`, "PATCH", {
        title: "Individuell geändert",
        blockType: "text",
        text: "Änderung",
      }),
      { params: Promise.resolve({ id }) },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ ok: false });
    expect(blockDb.updateMany).not.toHaveBeenCalled();
  });

  it("verhindert die Deaktivierung eines von einer aktiven Vorlage verwendeten Bausteins", async () => {
    templateDb.findMany.mockResolvedValue([{
      block_layout: [{ blockId: "practice_block_1", section: 1, order: 0 }],
    }]);
    const response = await PATCH(
      request("/api/practice/documentation-library/practice_block_1", "PATCH", { isActive: false }),
      { params: Promise.resolve({ id: "practice_block_1" }) },
    );

    expect(response.status).toBe(409);
    expect(blockDb.updateMany).not.toHaveBeenCalled();
  });

  it("löscht einen unbenutzten Block ohne historische Sessions zu prüfen", async () => {
    const response = await DELETE(
      request("/api/practice/documentation-library/practice_block_1", "DELETE"),
      { params: Promise.resolve({ id: "practice_block_1" }) },
    );

    expect(response.status).toBe(200);
    expect(blockDb.deleteMany).toHaveBeenCalledWith({
      where: { id: "practice_block_1", practice_id: "practice-1" },
    });
    expect(sessionDb.findMany).not.toHaveBeenCalled();
  });

  it("blockiert referenzierte Blocks und nennt alle abhängigen Vorlagen", async () => {
    templateDb.findMany.mockResolvedValue([
      { id: "template-1", name: "Aktive Vorlage", block_layout: [{ blockId: "practice_block_1" }] },
      { id: "template-2", name: "Inaktive Vorlage", block_layout: [{ blockId: "practice_block_1" }] },
    ]);
    const response = await DELETE(
      request("/api/practice/documentation-library/practice_block_1", "DELETE"),
      { params: Promise.resolve({ id: "practice_block_1" }) },
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      dependencies: [
        { id: "template-1", name: "Aktive Vorlage" },
        { id: "template-2", name: "Inaktive Vorlage" },
      ],
    });
    expect(blockDb.deleteMany).not.toHaveBeenCalled();
    expect(templateDb.updateMany).not.toHaveBeenCalled();
  });

  it("liefert beim Löschen praxisfremder Blocks 404", async () => {
    blockDb.findFirst.mockResolvedValue(null);
    const response = await DELETE(
      request("/api/practice/documentation-library/foreign", "DELETE"),
      { params: Promise.resolve({ id: "foreign" }) },
    );
    expect(response.status).toBe(404);
    expect(blockDb.deleteMany).not.toHaveBeenCalled();
  });

  it("verweigert Block-Löschen ohne Berechtigung", async () => {
    requireRole.mockResolvedValue({ account: null, error: NextResponse.json({ ok: false }, { status: 403 }) });
    const response = await DELETE(
      request("/api/practice/documentation-library/practice_block_1", "DELETE"),
      { params: Promise.resolve({ id: "practice_block_1" }) },
    );
    expect(response.status).toBe(403);
    expect(blockDb.findFirst).not.toHaveBeenCalled();
  });
});