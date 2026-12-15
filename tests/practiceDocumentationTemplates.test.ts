jest.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: jest.fn(),
    practiceDocumentationTemplate: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    practiceDocumentationBlock: { findMany: jest.fn(), create: jest.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  createPracticeDocumentationTemplate,
  detachSharedPracticeDocumentationBlocks,
  duplicatePracticeDocumentationTemplate,
  PracticeDocumentationTemplateBlockError,
  previewSharedPracticeDocumentationBlocks,
  resolveActivePracticeDocumentationTemplates,
  updatePracticeDocumentationTemplate,
  validatePracticeDocumentationTemplate,
} from "@/lib/practice/documentationTemplates";

const findTemplates = prisma.practiceDocumentationTemplate.findMany as jest.Mock;
const findBlocks = prisma.practiceDocumentationBlock.findMany as jest.Mock;
const createTemplate = prisma.practiceDocumentationTemplate.create as jest.Mock;
const findTemplate = prisma.practiceDocumentationTemplate.findFirst as jest.Mock;
const updateTemplate = prisma.practiceDocumentationTemplate.updateMany as jest.Mock;
const transaction = prisma.$transaction as jest.Mock;
const createBlock = prisma.practiceDocumentationBlock.create as jest.Mock;
const input = {
  name: " Kardiologische Stellungnahme ",
  outputFormat: "formell",
  documentTitleOption: "stellungnahme",
  blockLayout: [
    { blockId: "practice_block_2", section: 2, order: 1 },
    { blockId: "practice_block_1", section: 2, order: 0 },
  ],
};

describe("praxisbezogene Dokumentationsvorlagen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    findBlocks.mockResolvedValue([{ id: "practice_block_1" }, { id: "practice_block_2" }]);
    updateTemplate.mockResolvedValue({ count: 1 });
  });

  it("trimmt Metadaten und normalisiert die vorbereitete Abschnittsreihenfolge", () => {
    expect(validatePracticeDocumentationTemplate(input)).toEqual({
      ok: true,
      value: {
        name: "Kardiologische Stellungnahme",
        category: "documentation",
        outputFormat: "formell",
        documentTitleOption: "stellungnahme",
        blockLayout: [
          { blockId: "practice_block_1", section: 2, order: 0 },
          { blockId: "practice_block_2", section: 2, order: 1 },
        ],
        outputVariantIds: [],
        patientSignatureRequired: false,
      },
    });
  });

  it.each([
    { ...input, name: "" },
    { ...input, outputFormat: "xml" },
    { ...input, documentTitleOption: "andere" },
    { ...input, outputVariantIds: ["patientenbrief", "patientenbrief"] },
    { ...input, outputVariantIds: ["unbekannt"] },
    { ...input, blockLayout: [] },
    { ...input, blockLayout: [
      { blockId: "practice_block_1", section: 1, order: 0 },
      { blockId: "practice_block_1", section: 1, order: 1 },
    ] },
  ])("weist ungültige Vorlagen ab", (candidate) => {
    expect(validatePracticeDocumentationTemplate(candidate).ok).toBe(false);
  });

  it("lädt nur gültige aktive Praxisvorlagen und erhält deren Layout", async () => {
    findTemplates.mockResolvedValue([{
      id: "template-1",
      name: "Kardiologie",
      is_active: true,
      output_format: "informell",
      document_title_option: "arztbrief",
      block_layout: [{ blockId: "practice_block_1", section: 3, order: 0 }],
    }]);

    await expect(resolveActivePracticeDocumentationTemplates("practice-1")).resolves.toEqual([{
      id: "template-1",
      name: "Kardiologie",
      category: "documentation",
      outputFormat: "informell",
      documentTitleOption: "arztbrief",
      blockLayout: [{ blockId: "practice_block_1", section: 3, order: 0 }],
      outputVariantIds: [],
      patientSignatureRequired: false,
    }]);
    expect(findTemplates).toHaveBeenCalledWith({
      where: { practice_id: "practice-1", is_active: true },
      orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
  });

  it("speichert nur Referenzen auf aktive Blöcke derselben Praxis", async () => {
    const validation = validatePracticeDocumentationTemplate(input);
    if (!validation.ok) throw new Error(validation.error);
    createTemplate.mockResolvedValue({ id: "template-1" });
    await createPracticeDocumentationTemplate("practice-1", validation.value);

    expect(findBlocks).toHaveBeenCalledWith({
      where: {
        id: { in: ["practice_block_1", "practice_block_2"] },
        practice_id: "practice-1",
        is_active: true,
      },
      select: { id: true },
    });
    expect(createTemplate).toHaveBeenCalledWith({
      data: expect.not.objectContaining({ block_definitions: expect.anything() }),
    });
  });

  it("speichert und lädt mehrere Ausgabearten im bestehenden JSON-Feld", async () => {
    const validation = validatePracticeDocumentationTemplate({
      ...input,
      outputVariantIds: ["facharztbrief", "patientenbrief"],
    });
    if (!validation.ok) throw new Error(validation.error);
    createTemplate.mockResolvedValue({ id: "template-1" });
    await createPracticeDocumentationTemplate("practice-1", validation.value);

    const savedConfig = {
      schemaVersion: 1,
      placements: validation.value.blockLayout,
      outputVariantIds: ["facharztbrief", "patientenbrief"],
    };
    expect(createTemplate.mock.calls[0][0].data.block_layout).toEqual(savedConfig);
    findTemplates.mockResolvedValue([{
      id: "template-1",
      name: "Kardiologie",
      is_active: true,
      output_format: "formell",
      document_title_option: "stellungnahme",
      block_layout: savedConfig,
    }]);
    await expect(resolveActivePracticeDocumentationTemplates("practice-1")).resolves.toEqual([
      expect.objectContaining({
        id: "template-1",
        blockLayout: validation.value.blockLayout,
        outputVariantIds: ["facharztbrief", "patientenbrief"],
      }),
    ]);
  });

  it("erlaubt verschiedene Ausgabeangebote mit gemeinsam verwendeten Bausteinen", async () => {
    createTemplate.mockResolvedValue({ id: "template-1" });
    for (const outputVariantIds of [["patientenbrief"], ["facharztbrief", "krankenblatt"]]) {
      const validation = validatePracticeDocumentationTemplate({ ...input, outputVariantIds });
      if (!validation.ok) throw new Error(validation.error);
      await createPracticeDocumentationTemplate("practice-1", validation.value);
    }

    expect(createTemplate).toHaveBeenCalledTimes(2);
    expect(createTemplate.mock.calls.map(([call]) => call.data.block_layout)).toEqual([
      { schemaVersion: 1, placements: expect.any(Array), outputVariantIds: ["patientenbrief"] },
      { schemaVersion: 1, placements: expect.any(Array), outputVariantIds: ["facharztbrief", "krankenblatt"] },
    ]);
  });

  it("erhält Ausgabearten beim Bearbeiten einer Vorlage", async () => {
    const validation = validatePracticeDocumentationTemplate({
      ...input,
      outputVariantIds: ["krankenblatt"],
    });
    if (!validation.ok) throw new Error(validation.error);
    await updatePracticeDocumentationTemplate("practice-1", "template-1", validation.value);

    expect(prisma.practiceDocumentationTemplate.updateMany).toHaveBeenCalledWith({
      where: { id: "template-1", practice_id: "practice-1" },
      data: expect.objectContaining({
        block_layout: {
          schemaVersion: 1,
          placements: validation.value.blockLayout,
          outputVariantIds: ["krankenblatt"],
        },
      }),
    });
  });

  it("weist fehlende oder praxisfremde Blockreferenzen zurück", async () => {
    findBlocks.mockResolvedValue([{ id: "practice_block_1" }]);
    const validation = validatePracticeDocumentationTemplate(input);
    if (!validation.ok) throw new Error(validation.error);

    await expect(createPracticeDocumentationTemplate("practice-1", validation.value))
      .rejects.toBeInstanceOf(PracticeDocumentationTemplateBlockError);
    expect(createTemplate).not.toHaveBeenCalled();
  });

  it("dupliziert nur die Vorlage mit gleicher Konfiguration und gemeinsamen Blockreferenzen", async () => {
    findTemplate.mockResolvedValue({
      id: "template-1",
      name: "Kardiologische Stellungnahme",
      category: "profile",
      output_format: "formell",
      document_title_option: "stellungnahme",
      block_layout: {
        schemaVersion: 1,
        placements: input.blockLayout,
        outputVariantIds: ["patientenbrief", "krankenblatt"],
      },
      patient_signature_required: true,
    });
    findTemplates.mockResolvedValue([{ name: "Kardiologische Stellungnahme" }]);
    createTemplate.mockResolvedValue({ id: "template-2" });

    const duplicate = await duplicatePracticeDocumentationTemplate("practice-1", "template-1");

    expect(duplicate).toEqual({ id: "template-2" });
    expect(createTemplate).toHaveBeenCalledWith({
      data: {
        practice_id: "practice-1",
        name: "Kopie von Kardiologische Stellungnahme",
        category: "profile",
        output_format: "formell",
        document_title_option: "stellungnahme",
        block_layout: {
          schemaVersion: 1,
          placements: [
            { blockId: "practice_block_1", section: 2, order: 0 },
            { blockId: "practice_block_2", section: 2, order: 1 },
          ],
          outputVariantIds: ["patientenbrief", "krankenblatt"],
        },
        patient_signature_required: false,
      },
    });
    expect(createTemplate.mock.calls[0][0].data).not.toHaveProperty("block_definitions");
  });

  it("erzeugt bei Namenskollisionen eine verständliche neue Variante", async () => {
    findTemplate.mockResolvedValue({
      id: "template-1",
      name: "Kardiologie",
      output_format: "informell",
      document_title_option: "bericht",
      block_layout: input.blockLayout,
    });
    findTemplates.mockResolvedValue([{ name: "Kopie von Kardiologie" }, { name: "Kopie von Kardiologie (2)" }]);
    createTemplate.mockResolvedValue({ id: "template-3" });

    await duplicatePracticeDocumentationTemplate("practice-1", "template-1");

    expect(createTemplate.mock.calls[0][0].data.name).toBe("Kopie von Kardiologie (3)");
  });

  it("dupliziert keine Vorlage aus einer anderen Praxis", async () => {
    findTemplate.mockResolvedValue(null);
    await expect(duplicatePracticeDocumentationTemplate("practice-1", "foreign-template")).resolves.toBeNull();
    expect(createTemplate).not.toHaveBeenCalled();
  });

  it("zeigt gemeinsam verwendete Bausteine im Ziel-Layout in Platzierungsreihenfolge an", async () => {
    findTemplate.mockResolvedValue({
      id: "health-template",
      name: "Gesundheitsuntersuchung",
      block_layout: {
        schemaVersion: 1,
        placements: [
          { blockId: "shared-2", section: 2, order: 0 },
          { blockId: "private", section: 1, order: 0 },
          { blockId: "shared-1", section: 3, order: 0 },
        ],
        outputVariantIds: ["patientenbrief"],
      },
    });
    findTemplates.mockResolvedValue([{
      id: "health-template",
      block_layout: [
        { blockId: "shared-2", section: 2, order: 0 },
        { blockId: "private", section: 1, order: 0 },
        { blockId: "shared-1", section: 3, order: 0 },
      ],
    }, {
      id: "other-template",
      block_layout: [{ blockId: "shared-1", section: 1, order: 0 }, { blockId: "shared-2", section: 1, order: 1 }],
    }]);
    findBlocks.mockResolvedValue([
      { id: "shared-1", title: "Sorgen" },
      { id: "shared-2", title: "Therapieziele" },
    ]);

    await expect(previewSharedPracticeDocumentationBlocks("practice-1", "health-template")).resolves.toEqual({
      status: "ready",
      templateName: "Gesundheitsuntersuchung",
      blocks: [
        { id: "shared-2", title: "Therapieziele" },
        { id: "shared-1", title: "Sorgen" },
      ],
    });
  });

  it("entkoppelt nur die bestätigten Bausteine und erhält Abschnitt, Reihenfolge und Ausgabearten", async () => {
    const sourceDefinition = {
      schemaVersion: 1,
      visibleType: "text",
      block: { id: "shared-1", label: "Sorgen", displayOrder: 0, questionIds: ["shared-question"] },
      questions: [{ id: "shared-question", text: "Sorgen", type: "textarea", required: false }],
    };
    const targetLayout = {
      schemaVersion: 1,
      placements: [
        { blockId: "private", section: 2, order: 0 },
        { blockId: "shared-1", section: 2, order: 1 },
      ],
      outputVariantIds: ["patientenbrief", "krankenblatt"],
    };
    const target = { id: "health-template", block_layout: targetLayout };
    const other = { id: "other-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] };
    const sourceBlock = {
      id: "shared-1",
      title: "Sorgen",
      block_type: "text",
      definition: sourceDefinition,
      is_active: true,
    };
    const created: Array<Record<string, unknown>> = [];
    const tx = {
      practiceDocumentationTemplate: {
        findFirst: jest.fn().mockResolvedValue(target),
        findMany: jest.fn().mockResolvedValue([target, other]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      practiceDocumentationBlock: {
        findMany: jest.fn().mockImplementation(({ where }: { where: { id?: { in: string[] } } }) =>
          where.id ? [sourceBlock] : [{ title: "Sorgen" }]),
        create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => created.push(data)),
      },
    };
    transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => callback(tx));

    await expect(detachSharedPracticeDocumentationBlocks("practice-1", "health-template", ["shared-1"])).resolves.toMatchObject({
      status: "detached",
      blocks: [{ sourceId: "shared-1", sourceTitle: "Sorgen", copyTitle: "Kopie von Sorgen" }],
    });

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ practice_id: "practice-1", title: "Kopie von Sorgen", block_type: "text", is_active: true });
    expect((created[0]!.definition as { block: { id: string }; questions: Array<{ id: string }> }).block.id)
      .toBe(created[0]!.id);
    expect(tx.practiceDocumentationTemplate.updateMany).toHaveBeenCalledWith({
      where: { id: "health-template", practice_id: "practice-1" },
      data: { block_layout: {
        schemaVersion: 1,
        placements: [
          { blockId: "private", section: 2, order: 0 },
          { blockId: created[0]!.id, section: 2, order: 1 },
        ],
        outputVariantIds: ["patientenbrief", "krankenblatt"],
      } },
    });
    expect(other.block_layout).toEqual([{ blockId: "shared-1", section: 1, order: 0 }]);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: expect.anything(),
    });
  });

  it("verwirft eine veraltete Bestätigung ohne Kopien oder Layoutänderung", async () => {
    const tx = {
      practiceDocumentationTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: "health-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] }),
        findMany: jest.fn().mockResolvedValue([
          { id: "health-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] },
          { id: "other-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] },
        ]),
      },
      practiceDocumentationBlock: { findMany: jest.fn(), create: jest.fn() },
    };
    transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => callback(tx));

    await expect(detachSharedPracticeDocumentationBlocks("practice-1", "health-template", ["old-shared-id"])).resolves.toMatchObject({
      status: "conflict",
      message: expect.stringContaining("seit der Vorschau geändert"),
    });
    expect(tx.practiceDocumentationBlock.create).not.toHaveBeenCalled();
  });

  it("rollt die Transaktion zurück, wenn das Ziel-Layout nach dem Kopieren nicht aktualisiert werden kann", async () => {
    const persistedCopies: Array<Record<string, unknown>> = [];
    const sourceBlock = {
      id: "shared-1",
      title: "Sorgen",
      block_type: "text",
      definition: {
        schemaVersion: 1,
        visibleType: "text",
        block: { id: "shared-1", label: "Sorgen", displayOrder: 0, questionIds: ["shared-question"] },
        questions: [{ id: "shared-question", text: "Sorgen", type: "textarea", required: false }],
      },
      is_active: true,
    };
    const tx = {
      practiceDocumentationTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: "health-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] }),
        findMany: jest.fn().mockResolvedValue([
          { id: "health-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] },
          { id: "other-template", block_layout: [{ blockId: "shared-1", section: 1, order: 0 }] },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      practiceDocumentationBlock: {
        findMany: jest.fn().mockImplementation(({ where }: { where: { id?: { in: string[] } } }) =>
          where.id ? [sourceBlock] : [{ title: "Sorgen" }]),
        create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => persistedCopies.push(data)),
      },
    };
    transaction.mockImplementation(async (callback: (client: unknown) => Promise<unknown>) => {
      const before = [...persistedCopies];
      try {
        return await callback(tx);
      } catch (cause) {
        persistedCopies.splice(0, persistedCopies.length, ...before);
        throw cause;
      }
    });

    await expect(detachSharedPracticeDocumentationBlocks("practice-1", "health-template", ["shared-1"]))
      .rejects.toBeInstanceOf(PracticeDocumentationTemplateBlockError);
    expect(persistedCopies).toEqual([]);
  });
});