import { PDFDocument } from "pdf-lib";
import { inflateSync } from "node:zlib";
import type { PracticeDocumentationBlockDefinition } from "@/lib/practice/documentationBlocks";
import {
  buildPracticeDocumentationBlockDefinition,
  clonePracticeDocumentationBlockDefinition,
  getPracticeDocumentationConfiguredOutputVariantIds,
  getPracticeDocumentationOutputVariantStatuses,
  parsePracticeDocumentationBlockDefinition,
  removePracticeDocumentationAdditionalField,
  renamePracticeDocumentationAdditionalField,
  resolvePracticeDocumentationBlocks,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import { buildStructuredAppXml } from "@/lib/questionnaire/appTextXml";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import { formatSelectedOptionList } from "@/lib/questionnaire/selectedOptionList";
import { parseFrozenBlocks } from "@/lib/questionnaire/frozenBlocks";
import { buildSemanticMedicalRecordDocument } from "@/lib/questionnaire/buildMedicalRecordNote";
import { computeVisibleQuestionIds, evaluateCondition } from "@/lib/questionnaire/conditionalLogic";
import { resolveRepeatableFieldDocumentation } from "@/lib/questionnaire/formatAnswer";
import { buildQuestionnairePdfBytes } from "@/lib/questionnaire/pdfRenderer";
import { buildOptionsByQuestionId } from "@/lib/questionnaire/multiSelect";
import { validateFrozenAnswers } from "@/lib/questionnaire/validateFrozenAnswers";
import { moveInternalBlockPlacement } from "@/components/InternalDocumentationBlockOrganizer";
import { mergeInternalBlockPlacements } from "@/lib/questionnaire/internalBlockLayout";

describe("Aufzählung im Fließtext formatieren", () => {
  it.each([
    [[], ""],
    [["A"], "A"],
    [["A", "B"], "A und B"],
    [["A", "B", "C"], "A, B und C"],
    [[" A ", "", " B ", "C"], "A, B und C"],
  ])("formatiert %j als %j", (fragments, expected) => {
    expect(formatSelectedOptionList(fragments)).toBe(expected);
  });
});

describe("Bedingte feldübergreifende Aufzählungen", () => {
  const input = {
    title: "Beobachtungen",
    blockType: "selection",
    options: [{ value: "yes", label: "Ja", documentationText: "Ja" }, { value: "no", label: "Nein", documentationText: "Nein" }],
    additionalFields: [
      { id: "second", type: "select", label: "Zweites Feld", showForOptionValues: ["yes"], options: [{ value: "new", label: "Neu" }] },
      { id: "detail", type: "text", label: "Ergänzung", showForFieldId: "second", showForOptionValues: ["new"] },
    ],
    outputVariants: { patientenbrief: {
      fieldTexts: { second: { documentationText: "Nicht doppelt: zweiter Befund." }, detail: { documentationText: "Nicht doppelt: Zusatz." } },
      optionTexts: { __primary: { yes: { documentationText: "Nicht doppelt: erster Befund." } } },
      documentationSegments: [{ kind: "conditionalFieldList", prefix: "Befunde: ", suffix: ".", conjunction: "or", entries: [
        { fieldId: "__primary", optionValue: "yes", text: "erster Befund" },
        { fieldId: "second", optionValue: "new", text: "zweiter Befund", details: [{ fieldId: "detail", prefix: " (", suffix: ")" }] },
      ] }],
    } },
  };

  it("erhält Reihenfolge, optionale Details und Unterdrückung doppelter Texte beim Klonen und Einfrieren", () => {
    const validation = validatePracticeDocumentationBlock(input);
    if (!validation.ok) throw new Error(validation.error);
    const definition = clonePracticeDocumentationBlockDefinition(buildPracticeDocumentationBlockDefinition(validation.value));
    const clone = clonePracticeDocumentationBlockDefinition(JSON.parse(JSON.stringify(definition)));
    expect(clone.questions.map(({ id }) => id)).not.toEqual(definition.questions.map(({ id }) => id));
    for (const candidate of [definition, clone]) {
      const placements = [{ blockId: candidate.block.id, section: 1 as const, order: 0 }];
      const frozen = resolvePracticeDocumentationBlocks([{ definition: candidate }], placements);
      const frozenBlocks = parseFrozenBlocks(JSON.parse(JSON.stringify(frozen)))!;
      const [primary, second, detail] = frozenBlocks[0].questions;
      const project = (answers: Record<string, string>) => buildPracticeOutputProjection({ frozenBlocks, answers, outputVariantId: "patientenbrief" }).compactText;
      expect(project({ [primary.id]: "yes" })).toBe("Befunde: erster Befund.");
      expect(project({ [detail.id]: "Sichtbarer Zusatz", [second.id]: "new", [primary.id]: "yes" })).toBe("Befunde: erster Befund oder zweiter Befund (Sichtbarer Zusatz).");
      expect(project({ [primary.id]: "yes", [second.id]: "new", [detail.id]: " " })).toBe("Befunde: erster Befund oder zweiter Befund.");
      expect(project({ [primary.id]: "no", [detail.id]: "Ausgeblendeter Zusatz" })).toBe("");
    }
    expect(removePracticeDocumentationAdditionalField({ ...validation.value, additionalFields: validation.value.additionalFields ?? [] }, "detail").ok).toBe(false);
  });

  it("weist verwaiste Quellen, ungültige Werte und doppelte Einträge zurück", () => {
    for (const patch of [{ fieldId: "anderer_baustein" }, { optionValue: "frei_erfunden" }, { text: " " }]) {
      const candidate = structuredClone(input);
      Object.assign(candidate.outputVariants.patientenbrief.documentationSegments[0].entries[0], patch);
      expect(validatePracticeDocumentationBlock(candidate).ok).toBe(false);
    }
    const candidate = structuredClone(input);
    const entries = candidate.outputVariants.patientenbrief.documentationSegments[0].entries;
    entries.push(entries[0]);
    expect(validatePracticeDocumentationBlock(candidate).ok).toBe(false);
  });

  it("behält die Einzeltexte nicht übernommener Mehrfachoptionen bei", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Auswahl", blockType: "list", options: input.options,
      outputVariants: { patientenbrief: {
        documentationSegments: [{ kind: "conditionalFieldList", prefix: "Zusammenfassung: ", suffix: ".", entries: [
          { fieldId: "__primary", optionValue: "yes", text: "Ja" },
        ] }],
        optionTexts: { __primary: { yes: { documentationText: "Doppelte Auswahl." }, no: { documentationText: "Weitere Auswahl." } } },
      } },
    });
    if (!validation.ok) throw new Error(validation.error);
    const definition = clonePracticeDocumentationBlockDefinition(buildPracticeDocumentationBlockDefinition(validation.value));
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }], [{ blockId: definition.block.id, section: 1, order: 0 }]);
    const [question] = frozenBlocks[0].questions;
    const text = buildPracticeOutputProjection({ frozenBlocks, outputVariantId: "patientenbrief", answers: { [question.id]: "no, yes" } }).compactText;
    expect(text).toContain("Zusammenfassung: Ja.");
    expect(text).toContain("Weitere Auswahl.");
    expect(text).not.toContain("Doppelte Auswahl.");
  });

  it("wertet Wiederholungszeilen getrennt aus und gibt Zusatztexte nicht nochmals aus", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Verlauf", blockType: "repeatable",
      additionalFields: [
        { id: "status", type: "select", label: "Status", options: [{ value: "new", label: "Neu" }, { value: "stable", label: "Unverändert" }] },
        { id: "note", type: "text", label: "Notiz" },
      ],
      outputVariants: { patientenbrief: { repeatableGroups: { __primary: { fieldTexts: {
        status: { documentationSegments: [{ kind: "conditionalFieldList", prefix: "Befund: ", suffix: ".", entries: [
          { fieldId: "status", optionValue: "new", text: "neu", details: [{ fieldId: "note", prefix: " (", suffix: ")" }] },
          { fieldId: "status", optionValue: "stable", text: "unverändert", details: [{ fieldId: "note", prefix: " (", suffix: ")" }] },
        ] }] },
        note: { documentationText: "Doppelte Notiz" },
      } } } } },
    });
    if (!validation.ok) throw new Error(validation.error);
    const definition = clonePracticeDocumentationBlockDefinition(buildPracticeDocumentationBlockDefinition(validation.value));
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }], [{ blockId: definition.block.id, section: 1, order: 0 }]);
    const [group] = frozenBlocks[0].questions;
    const [status, note] = group.groupSchema!;
    const text = buildPracticeOutputProjection({ frozenBlocks, outputVariantId: "patientenbrief", answers: {
      [group.id]: JSON.stringify([{ [status.key]: "new", [note.key]: "A" }, { [status.key]: "stable" }]),
    } }).compactText;
    expect(text).toBe("Befund: neu (A).\nBefund: unverändert.");
  });

  it("erhält Absatzgrenzen im XML und ersetzt den Grundtext nur bei vorhandenem Zusatz", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Befunde", blockType: "selection",
      options: [{ value: "yes", label: "Ja", documentationText: "Ja" }, { value: "no", label: "Nein", documentationText: "Nein" }],
      additionalFields: [{
        id: "note", type: "multi_select", label: "Zusatz", showForOptionValues: ["yes"],
        options: [{ value: "memory", label: "Gedächtnis" }, { value: "orientation", label: "Orientierung" }],
      }],
      outputVariants: { patientenbrief: { optionTexts: { __primary: { yes: { outputMode: "none" }, no: { outputMode: "none" } } }, documentationSegments: [
        { kind: "text", text: "Vorher." },
        { kind: "conditionalFieldList", asParagraph: true, prefix: "Befund: ", suffix: ".", entries: [
          { fieldId: "__primary", optionValue: "yes", text: "Grundtext", detailsMode: "replace", details: [
            { fieldId: "note", optionValue: "memory", text: "Gedächtnis", prefix: "Hinweis: (", suffix: ")" },
            { fieldId: "note", optionValue: "orientation", text: "Orientierung", prefix: "Hinweis: (", suffix: ")" },
          ] },
        ] },
        { kind: "text", text: "Danach." },
      ] } },
    });
    if (!validation.ok) throw new Error(validation.error);
    const definition = clonePracticeDocumentationBlockDefinition(buildPracticeDocumentationBlockDefinition(validation.value));
    const frozenBlocks = parseFrozenBlocks(JSON.parse(JSON.stringify(resolvePracticeDocumentationBlocks(
      [{ definition }], [{ blockId: definition.block.id, section: 1, order: 0 }],
    ))))!;
    const [primary, note] = frozenBlocks[0].questions;
    const project = (detail: string) => buildPracticeOutputProjection({ frozenBlocks, outputVariantId: "patientenbrief", answers: {
      [primary.id]: "yes", [note.id]: detail,
    } });
    const withDetail = project("memory,orientation");
    expect(withDetail.compactText).toBe("Vorher.\nBefund: Hinweis: (Gedächtnis und Orientierung).\nDanach.");
    expect(withDetail.semanticDocument.sections[0].items.filter(({ type }) => type === "bodyText").map(({ text }) => text))
      .toEqual(["Vorher.", "Befund: Hinweis: (Gedächtnis und Orientierung).", "Danach."]);
    const xml = buildStructuredAppXml(withDetail.semanticDocument);
    expect(xml.match(/<item type="bodyText">/g)).toHaveLength(3);
    expect(xml).toContain("<item type=\"bodyText\">Befund: Hinweis: (Gedächtnis und Orientierung).</item>");
    expect(xml).not.toContain("\u001e");
    expect(project(" ").compactText).toBe("Vorher.\nBefund: Grundtext.\nDanach.");
    expect(project("unbekannt").compactText).toBe("Vorher.\nBefund: Grundtext.\nDanach.");
    expect(buildPracticeOutputProjection({ frozenBlocks, outputVariantId: "patientenbrief", answers: {
      [primary.id]: "no", [note.id]: "memory,orientation",
    } }).compactText).toBe("Vorher.Danach.");
  });

  it("gibt vollständige Leerfalltexte nur in der sichtbaren Elternbedingung aus", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Verlauf", blockType: "selection",
      options: [{ value: "yes", label: "Ja", documentationText: "Ja" }, { value: "no", label: "Nein", documentationText: "Nein" }],
      additionalFields: [
        { id: "parent", type: "select", label: "Elternbedingung", options: [{ value: "active", label: "Aktiv" }], showForOptionValues: ["yes"] },
        { id: "status", type: "select", label: "Status", options: [{ value: "active", label: "Aktiv" }, { value: "inactive", label: "Inaktiv" }], showForOptionValues: ["yes", "no"] },
        { id: "items", type: "multi_select", label: "Einträge", options: [{ value: "a", label: "A" }], showForOptionValues: ["yes", "no"] },
      ],
      outputVariants: { patientenbrief: { optionTexts: {
        __primary: { yes: { outputMode: "none" }, no: { outputMode: "none" } },
        items: { a: { outputMode: "none" } },
      }, documentationSegments: [{
        kind: "conditional", fieldId: "parent", optionValue: "active", segments: [
          { kind: "conditionalFieldList", emptyFallback: "Kein passender Status.", entries: [
            { fieldId: "status", optionValue: "active", text: "Aktiver Status" },
          ] },
          { kind: "text", text: " und " },
          { kind: "selectedOptionList", fieldId: "items", emptyFallback: "Keine Einträge." },
        ],
      }] } },
    });
    if (!validation.ok) throw new Error(validation.error);
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozenBlocks = parseFrozenBlocks(JSON.parse(JSON.stringify(resolvePracticeDocumentationBlocks(
      [{ definition }], [{ blockId: definition.block.id, section: 1, order: 0 }],
    ))))!;
    const [primary, parent, status, items] = frozenBlocks[0].questions;
    const project = (answers: Record<string, string>) => buildPracticeOutputProjection({ frozenBlocks, outputVariantId: "patientenbrief", answers }).compactText;
    expect(project({ [primary.id]: "yes", [parent.id]: "active", [status.id]: "inactive", [items.id]: "" }))
      .toBe("Kein passender Status. und Keine Einträge.");
    expect(project({ [primary.id]: "yes", [parent.id]: "active", [status.id]: "inactive", [items.id]: "unbekannt" }))
      .toBe("Kein passender Status. und Keine Einträge.");
    expect(project({ [primary.id]: "yes", [parent.id]: "", [status.id]: "inactive", [items.id]: "" })).toBe("");
    expect(project({ [primary.id]: "no", [parent.id]: "active", [status.id]: "inactive", [items.id]: "unbekannt" })).toBe("");
  });
});

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  await PDFDocument.load(bytes);
  const raw = Buffer.from(bytes).toString("latin1");
  const streams: string[] = [];
  for (const match of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      streams.push(inflateSync(Buffer.from(match[1]!, "latin1")).toString("latin1"));
    } catch {
      streams.push(match[1]!);
    }
  }
  return streams
    .join(" ")
    .replace(/<([0-9A-F]+)>\s+Tj/g, (_, hex: string) =>
      Buffer.from(hex, "hex").toString("latin1"),
    );
}

describe("Dokumentationsbausteine der Praxisbibliothek", () => {
  it.each([
    ["text", "textarea"],
    ["selection", "select"],
    ["measurement", "number"],
    ["month", "month"],
    ["list", "multi_select"],
    ["hint", "textarea"],
  ] as const)("bildet %s auf %s ab", (blockType, questionType) => {
    const validation = validatePracticeDocumentationBlock({
      title: "Baustein",
      blockType,
      text: "Dokumentation",
      unit: "mmHg",
      options: [
        { label: "Ja", documentationText: "Bestätigt" },
        { label: "Nein", documentationText: "Verneint" },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(definition.questions[0].type).toBe(questionType);
    if (blockType === "text") {
      expect(definition.questions[0]).toEqual(expect.objectContaining({
        documentationItemType: "bodyText",
        omitDocumentationLabel: true,
        documentationSegments: [{ kind: "answerRef", questionId: definition.questions[0].id }],
      }));
    }
    if (blockType === "hint") {
      expect(definition.questions[0]).toEqual(expect.objectContaining({
        required: false,
        documentationItemType: "freeText",
        omitDocumentationLabel: true,
        documentationSegments: [{ kind: "answerRef", questionId: definition.questions[0].id }],
      }));
    }
  });

  it("bewahrt getrennte Bezeichnungs- und Ausgabetexte sowie stabile IDs beim Bearbeiten", () => {
    const initial = buildPracticeDocumentationBlockDefinition({
      title: "Auswahl",
      blockType: "selection",
      options: [
        { label: "Sichtbar A", documentationText: "Ausgabe A" },
        { label: "Sichtbar B", documentationText: "Ausgabe B" },
      ],
    });
    const options = initial.questions[0].options;
    expect(options?.[0]).toEqual(expect.objectContaining({ label: "Sichtbar A", documentationText: "Ausgabe A" }));

    const updated = buildPracticeDocumentationBlockDefinition({
      title: "Auswahl neu",
      blockType: "selection",
      options: (options ?? []).map((option) => typeof option === "string"
        ? { label: option, documentationText: option }
        : { value: option.value, label: `${option.label} neu`, documentationText: option.documentationText ?? option.label }),
    }, initial);
    expect(updated.block.id).toBe(initial.block.id);
    expect(updated.questions[0].id).toBe(initial.questions[0].id);
    expect(updated.questions[0].options?.map((option) => typeof option === "string" ? option : option.value))
      .toEqual(options?.map((option) => typeof option === "string" ? option : option.value));
  });

  it("speichert einen langen mehrzeiligen Absatz und lädt ihn vollständig wieder", () => {
    const content = `${"Ich bin damit einverstanden, dass meine Hausarztpraxis MVZ Kreuzberg, Skalitzer Str. 33, 10999 Berlin bei den nachfolgend genannten Ärztinnen und Ärzten, Facharztpraxen oder medizinischen Einrichtungen bereits vorhandene Befunde, Arztbriefe und sonstige für meine aktuelle hausärztliche Behandlung erforderliche medizinische Unterlagen anfordert."}\n\n${"Ich willige zugleich ein, dass die nachfolgend genannten Ärztinnen und Ärzte, Praxen oder Einrichtungen die hierfür erforderlichen medizinischen Unterlagen und Gesundheitsdaten an meine oben genannte Hausarztpraxis übermitteln dürfen."}`;
    expect(content.length).toBeGreaterThan(500);
    const validation = validatePracticeDocumentationBlock({
      title: "Einwilligung Befundanforderung – Einleitung",
      blockType: "paragraph",
      text: content,
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const initial = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(initial.questions[0]).toEqual(expect.objectContaining({
      type: "textarea",
      documentationItemType: "bodyText",
      documentationText: content,
    }));
    const reopened = parsePracticeDocumentationBlockDefinition(initial);
    expect(reopened.visibleType).toBe("paragraph");
    expect(reopened.questions[0]?.documentationText).toBe(content);
    expect(reopened.questions[0]?.documentationText).toContain("\n\n");
  });

  it("hält den Bibliothekstitel standardmäßig als unsichtbare semantische Blockgrenze", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Interner Bibliothekstitel",
      blockType: "paragraph",
      text: "Der medizinische Inhalt bleibt sichtbar.",
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const document = buildSemanticMedicalRecordDocument({
      answers: {},
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    });
    const items = document.sections.flatMap((section) => section.items);

    expect(items).toEqual([
      expect.objectContaining({
        type: "heading",
        text: "Interner Bibliothekstitel",
        headingVisibility: "spacingOnly",
      }),
      expect.objectContaining({
        type: "bodyText",
        text: "Der medizinische Inhalt bleibt sichtbar.",
      }),
    ]);
    expect(buildStructuredAppXml(document)).toContain(
      '<item type="heading" level="1" visibility="spacingOnly">Interner Bibliothekstitel</item>',
    );
  });

  it("erhält eine ausdrücklich sichtbare Praxisblock-Überschrift", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Gewünschte Überschrift",
      blockType: "paragraph",
      text: "Dokumentierter Inhalt.",
    });
    definition.block.structuredHeadingVisibility = "visible";
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const document = buildSemanticMedicalRecordDocument({
      answers: {},
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    });
    const heading = document.sections.flatMap((section) => section.items)
      .find((item) => item.type === "heading");

    expect(heading).toEqual(expect.objectContaining({
      text: "Gewünschte Überschrift",
      headingVisibility: "visible",
    }));
    expect(buildStructuredAppXml(document)).toContain(
      '<item type="heading" level="1">Gewünschte Überschrift</item>',
    );
  });

  it("hält aufeinanderfolgende Absatzinhalte vollständig und ihre technischen Titel unsichtbar", () => {
    const contents = [
      "Erster medizinischer Absatz.",
      "Zweiter medizinischer Absatz.",
      "Dritter medizinischer Absatz.",
    ];
    const definitions = contents.map((text, index) => buildPracticeDocumentationBlockDefinition({
      title: `Technischer Baustein ${index + 1}`,
      blockType: "paragraph",
      text,
    }));
    const frozenBlocks = resolvePracticeDocumentationBlocks(
      definitions.map((definition) => ({ definition })),
    );
    const document = buildSemanticMedicalRecordDocument({
      answers: {},
      selected_block_ids: definitions.map((definition) => definition.block.id),
      frozenBlocks,
      internalWorkflowId: null,
    });
    const items = document.sections.flatMap((section) => section.items);
    const headings = items.filter((item) => item.type === "heading");
    const bodyTexts = items.filter((item) => item.type === "bodyText");
    const xml = buildStructuredAppXml(document);

    expect(headings).toHaveLength(3);
    expect(headings.every((item) => item.headingVisibility === "spacingOnly")).toBe(true);
    expect(bodyTexts.map((item) => item.text)).toEqual(contents);
    expect(xml.match(/visibility="spacingOnly"/g)).toHaveLength(3);
    for (const content of contents) expect(xml).toContain(content);
  });

  it("gibt normalen Freitext ohne Label als bodyText aus und lässt leere Eingaben weg", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Ergänzung",
      blockType: "text",
      text: "Welche Ergänzung soll dokumentiert werden?",
    });
    const question = definition.questions[0];
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const populated = buildSemanticMedicalRecordDocument({
      answers: { [question.id]: "Kontrolle in vier Wochen." },
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    });
    const populatedItems = populated.sections.flatMap((section) => section.items);
    expect(populatedItems).toContainEqual(expect.objectContaining({
      type: "bodyText",
      text: "Kontrolle in vier Wochen.",
    }));
    expect(buildStructuredAppXml(populated)).not.toContain("Welche Ergänzung");

    const empty = buildSemanticMedicalRecordDocument({
      answers: { [question.id]: "" },
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    });
    expect(empty.sections.flatMap((section) => section.items)).toHaveLength(0);
  });

  it("gibt Hinweise labelfrei als freeText für den bestehenden Word-Präfix aus", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Zusatzhinweis",
      blockType: "hint",
      text: "Welcher Hinweis soll ergänzt werden?",
    });
    const question = definition.questions[0];
    const document = buildSemanticMedicalRecordDocument({
      answers: { [question.id]: "Befund bitte zeitnah übermitteln." },
      selected_block_ids: [definition.block.id],
      frozenBlocks: resolvePracticeDocumentationBlocks([{ definition }]),
      internalWorkflowId: null,
    });
    const xml = buildStructuredAppXml(document);
    expect(xml).toContain('<item type="freeText">Befund bitte zeitnah übermitteln.</item>');
    expect(xml).not.toContain("Welcher Hinweis");
    expect(xml).not.toContain("Hinweis: Hinweis:");
  });

  it("behandelt normale Dokumentationsinhalte als Plaintext ohne Linksemantik", () => {
    const paragraph = buildPracticeDocumentationBlockDefinition({
      title: "KIM-Hinweis",
      blockType: "paragraph",
      text: "Kontakt: mvzkreuzberg.723236900@i-motion.kim.telematik",
    });
    const text = buildPracticeDocumentationBlockDefinition({
      title: "Rückfrage",
      blockType: "text",
      text: "URL der Rückmeldung",
    });
    const hint = buildPracticeDocumentationBlockDefinition({
      title: "Hinweis",
      blockType: "hint",
      text: "E-Mail-Adresse",
    });
    const list = buildPracticeDocumentationBlockDefinition({
      title: "Weitere Informationen",
      blockType: "list",
      sharedDocumentationText: "Weitere Angaben unter https://example.test/info",
      options: [{ label: "Onlinebefund", documentationText: "https://example.test/befund?format=xml&lang=de" }],
    });
    const repeatable = buildPracticeDocumentationBlockDefinition({
      title: "Kontakt",
      blockType: "repeatable",
      additionalFields: [
        { id: "url", label: "URL", type: "text", documentationText: "URL:" },
        { id: "email", label: "E-Mail", type: "text", documentationText: "E-Mail:" },
      ],
    });
    const repeatableQuestion = repeatable.questions[0]!;
    const listQuestion = list.questions[0]!;
    const document = buildSemanticMedicalRecordDocument({
      answers: {
        [text.questions[0]!.id]: "https://example.test/rueckfrage?format=xml&lang=de",
        [hint.questions[0]!.id]: "support@example.de",
        [listQuestion.id]: listQuestion.options?.[0] && typeof listQuestion.options[0] !== "string"
          ? listQuestion.options[0].value
          : "",
        [repeatableQuestion.id]: JSON.stringify([{
          url: "https://example.test/detail?format=xml&lang=de",
          email: "detail@example.de",
        }]),
      },
      selected_block_ids: [paragraph.block.id, text.block.id, hint.block.id, list.block.id, repeatable.block.id],
      frozenBlocks: resolvePracticeDocumentationBlocks([
        { definition: paragraph },
        { definition: text },
        { definition: hint },
        { definition: list },
        { definition: repeatable },
      ]),
      internalWorkflowId: null,
    });
    const semanticText = document.sections.flatMap((section) => section.items).map((item) => item.text).join("\n");
    const xml = buildStructuredAppXml(document);

    expect(semanticText).toContain("Kontakt: mvzkreuzberg.723236900@i-motion.kim.telematik");
    expect(semanticText).toContain("https://example.test/rueckfrage?format=xml&lang=de");
    expect(semanticText).toContain("support@example.de");
    expect(semanticText).toContain("Weitere Angaben unter https://example.test/info");
    expect(semanticText).toContain("https://example.test/befund?format=xml&lang=de");
    expect(semanticText).toContain("https://example.test/detail?format=xml&lang=de");
    expect(semanticText).toContain("detail@example.de");
    expect(xml).toContain("https://example.test/rueckfrage?format=xml&amp;lang=de");
    expect(xml).toContain("https://example.test/befund?format=xml&amp;lang=de");
    expect(xml).toContain("https://example.test/detail?format=xml&amp;lang=de");
    expect(xml).toContain("support@example.de");
    expect(xml).not.toContain("mailto:");
    expect(xml).not.toContain("<w:hyperlink");
    expect(xml).not.toContain("<a ");
  });

  it("behält Text als labelfreie Fließtexteingabe mit Feldbezeichnungsvalidierung bei", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Konkrete Fragestellung / insbesondere",
      blockType: "text",
      text: "Konkrete Fragestellung / insbesondere",
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(buildPracticeDocumentationBlockDefinition(validation.value).questions[0]).toEqual(expect.objectContaining({
      type: "textarea",
      documentationItemType: "bodyText",
      omitDocumentationLabel: true,
    }));
    expect(validatePracticeDocumentationBlock({ title: "Text", blockType: "text", text: "Zeile 1\nZeile 2" }).ok).toBe(false);
  });

  it("akzeptiert genau eine Auswahloption mit statischem Ausgabetext", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Einzelauswahl",
      blockType: "selection",
      options: [{ label: "Reiseunfähig", documentationText: "Reiseunfähig" }],
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(validation.value.options).toHaveLength(1);
  });

  it("akzeptiert genau eine Auswahloption mit strukturierter Komposition ohne documentationText", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Leistungseinschränkung",
      blockType: "selection",
      options: [{
        label: "Reiseunfähig",
        documentationText: "",
        documentationSegments: [
          { kind: "text", text: "Vom " },
          { kind: "answerRef", fieldId: "from" },
          { kind: "text", text: " bis " },
          { kind: "answerRef", fieldId: "to" },
          { kind: "text", text: " reiseunfähig." },
        ],
      }],
      additionalFields: [
        { id: "from", label: "Von", type: "date", showForOptionValues: ["Reiseunfähig"] },
        { id: "to", label: "Bis", type: "date", showForOptionValues: ["Reiseunfähig"] },
      ],
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(validation.value.options?.[0].documentationText).toBe("");
    expect(validation.value.options?.[0].documentationSegments).toHaveLength(5);
  });

  it("lehnt eine Option ohne statischen oder strukturierten Ausgabetext ab", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Unvollständige Auswahl",
      blockType: "selection",
      options: [{ label: "Reiseunfähig", documentationText: "" }],
    });

    expect(validation).toEqual({
      ok: false,
      error: "Baustein „Unvollständige Auswahl“, Standardausgabe für Option „Reiseunfähig“: Text oder mindestens ein gültiges Segment ist erforderlich.",
    });
  });

  it("baut eine abhängige Select-Zusatzfrage und zwei bedingte Ausgabezweige auf", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Leistungseinschränkung / Befreiung",
      blockType: "selection",
      options: [{
        value: "travel_unfit",
        label: "Reiseunfähig",
        documentationText: "",
        documentationSegments: [
          { kind: "text", text: "Vom " },
          { kind: "answerRef", fieldId: "from" },
          { kind: "conditional", fieldId: "end", optionValue: "date", segments: [
            { kind: "text", text: " bis " },
            { kind: "answerRef", fieldId: "to" },
          ] },
          { kind: "conditional", fieldId: "end", optionValue: "open", segments: [
            { kind: "text", text: " bis auf Weiteres" },
          ] },
          { kind: "text", text: " reiseunfähig." },
        ],
      }],
      additionalFields: [
        { id: "from", label: "Von", type: "date", required: true, showForOptionValues: ["travel_unfit"] },
        { id: "end", label: "Ende", type: "select", options: [{ value: "date", label: "Bis Datum" }, { value: "open", label: "Bis auf Weiteres" }], required: true, showForOptionValues: ["travel_unfit"] },
        { id: "to", label: "Bis", type: "date", required: true, showForFieldId: "end", showForOptionValues: ["date"] },
      ],
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(definition.questions.map((question) => question.type)).toEqual(["select", "date", "select", "date"]);
    expect(definition.block.conditionalRules).toEqual(expect.arrayContaining([
      expect.objectContaining({ targetId: definition.questions[3].id, condition: expect.objectContaining({ target: expect.objectContaining({ questionId: definition.questions[2].id }), value: "date" }) }),
    ]));
    const option = definition.questions[0].options?.[0];
    expect(typeof option).toBe("object");
    if (!option || typeof option === "string") return;
    expect(option.documentationSegments).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "conditional", questionId: definition.questions[2].id, optionValue: "date" }),
      expect.objectContaining({ kind: "conditional", questionId: definition.questions[2].id, optionValue: "open" }),
    ]));
  });

  it("wertet bedingte Pflichtfelder im Frozen- und Submit-Pfad aus", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Reise(un)fähigkeit",
      blockType: "selection",
      options: [
        { value: "travel_unfit", label: "Reiseunfähig", documentationText: "Reiseunfähig" },
        { value: "fit", label: "Reisefähig", documentationText: "Reisefähig" },
      ],
      additionalFields: [
        { id: "endMode", label: "Ende", type: "select", options: [{ value: "date", label: "Bis Datum" }, { value: "open", label: "Bis auf Weiteres" }], required: true, showForOptionValues: ["travel_unfit"] },
        { id: "end", label: "Enddatum", type: "date", required: true, showForFieldId: "endMode", showForOptionValues: ["date"] },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozen = resolvePracticeDocumentationBlocks([{ definition }]);
    const primaryId = definition.questions[0].id;
    const endModeId = definition.questions[1].id;
    const endId = definition.questions[2].id;
    const travelUnfitValue = (definition.questions[0].options?.[0] as { value: string }).value;

    expect(frozen[0].conditionalRules).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "showQuestion", targetId: endId }),
    ]));
    expect(validateFrozenAnswers({ [primaryId]: travelUnfitValue, [endModeId]: "open" }, frozen)).toMatchObject({ ok: true });
    expect(validateFrozenAnswers({ [primaryId]: travelUnfitValue, [endModeId]: "date" }, frozen)).toMatchObject({ ok: false, invalidQuestionIds: [endId] });
  });

  it("blendet eine körperlich bedingte Zusatzfrage bei psychischer Auswahl aus", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Ärztliche Stellungnahme",
      blockType: "selection",
      options: [
        { value: "physical", label: "Körperlich", documentationText: "Körperlich" },
        { value: "psychological", label: "Psychisch", documentationText: "Psychisch" },
      ],
      additionalFields: [
        { id: "limitations", label: "Konkrete nicht mögliche Belastungen", type: "textarea", required: true, showForOptionValues: ["physical"] },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozen = resolvePracticeDocumentationBlocks([{ definition }]);
    const primaryId = definition.questions[0].id;
    const limitationsId = definition.questions[1].id;
    const psychologicalValue = (definition.questions[0].options?.[1] as { value: string }).value;
    const physicalValue = (definition.questions[0].options?.[0] as { value: string }).value;

    expect(validateFrozenAnswers({ [primaryId]: psychologicalValue }, frozen)).toMatchObject({ ok: true });
    expect(validateFrozenAnswers({ [primaryId]: physicalValue }, frozen)).toMatchObject({ ok: false, invalidQuestionIds: [limitationsId] });
  });

  it("löst eine Zusatzangabe innerhalb einer bedingten Variante auf", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Reise(un)fähigkeit",
      blockType: "selection",
      options: [{
        value: "travel_unfit",
        label: "Reiseunfähig",
        documentationText: "",
        documentationSegments: [
          { kind: "text", text: "Aufgrund ihrer/seiner Erkrankung ist der o. g. Patient / die o. g. Patientin aus ärztlicher Sicht vom " },
          { kind: "answerRef", fieldId: "start" },
          { kind: "conditional", fieldId: "endMode", optionValue: "date", segments: [
            { kind: "text", text: " bis voraussichtlich zum " },
            { kind: "answerRef", fieldId: "end" },
            { kind: "text", text: " reiseunfähig." },
          ] },
          { kind: "conditional", fieldId: "endMode", optionValue: "open", segments: [{ kind: "text", text: " bis auf Weiteres reiseunfähig." }] },
        ],
      }],
      additionalFields: [
        { id: "start", label: "Startdatum", type: "date", required: true, showForOptionValues: ["travel_unfit"] },
        { id: "endMode", label: "Ende", type: "select", options: [{ value: "date", label: "bis Datum" }, { value: "open", label: "bis auf Weiteres" }], required: true, showForOptionValues: ["travel_unfit"] },
        { id: "end", label: "Enddatum", type: "date", required: true, showForFieldId: "endMode", showForOptionValues: ["date"] },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const option = definition.questions[0].options?.[0];
    expect(typeof option).toBe("object");
    if (!option || typeof option === "string") return;
    expect(option.documentationSegments).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "conditional", optionValue: "date", segments: expect.arrayContaining([
        expect.objectContaining({ kind: "answerRef", questionId: definition.questions[3].id }),
      ]) }),
    ]));
  });

  it("verwendet contains für Multi-Choice-Quellen und equals für normale Auswahl", () => {
    const multiValidation = validatePracticeDocumentationBlock({
      title: "Mitgegeben",
      blockType: "list",
      options: [
        { value: "plan", label: "Medikamentenplan", documentationText: "Medikamentenplan wurde mitgegeben." },
        { value: "referral", label: "Überweisung", documentationText: "Überweisung wurde mitgegeben." },
      ],
      additionalFields: [{ id: "note", label: "Hinweis", type: "text", showForOptionValues: ["plan"] }],
    });
    expect(multiValidation.ok).toBe(true);
    if (!multiValidation.ok) return;
    const multiDefinition = buildPracticeDocumentationBlockDefinition(multiValidation.value);
    const multiRule = multiDefinition.block.conditionalRules?.[0];
    const planValue = (multiDefinition.questions[0].options?.[0] as { value: string }).value;
    const referralValue = (multiDefinition.questions[0].options?.[1] as { value: string }).value;
    expect(multiRule).toMatchObject({ condition: { operator: "contains", value: planValue } });
    expect(evaluateCondition(multiRule!.condition, { [multiDefinition.questions[0].id]: planValue }, undefined, buildOptionsByQuestionId(multiDefinition.questions))).toBe(true);
    expect(evaluateCondition(multiRule!.condition, { [multiDefinition.questions[0].id]: `${planValue}, ${referralValue}` }, undefined, buildOptionsByQuestionId(multiDefinition.questions))).toBe(true);
    expect(evaluateCondition(multiRule!.condition, { [multiDefinition.questions[0].id]: referralValue }, undefined, buildOptionsByQuestionId(multiDefinition.questions))).toBe(false);
    const frozen = resolvePracticeDocumentationBlocks([{ definition: multiDefinition }]);
    expect(frozen[0]).toEqual(expect.objectContaining({
      conditionalRules: [expect.objectContaining({ condition: expect.objectContaining({ operator: "contains", value: planValue }) })],
    }));
    expect(frozen[0]?.questions[0]?.options?.[0]).toMatchObject({ documentationText: "Medikamentenplan wurde mitgegeben." });

    const selectValidation = validatePracticeDocumentationBlock({
      title: "Status",
      blockType: "selection",
      options: [
        { value: "yes", label: "Ja", documentationText: "Ja." },
        { value: "no", label: "Nein", documentationText: "Nein." },
      ],
      additionalFields: [{ id: "note", label: "Hinweis", type: "text", showForOptionValues: ["yes"] }],
    });
    expect(selectValidation.ok).toBe(true);
    if (!selectValidation.ok) return;
    const selectDefinition = buildPracticeDocumentationBlockDefinition(selectValidation.value);
    const yesValue = (selectDefinition.questions[0].options?.[0] as { value: string }).value;
    expect(selectDefinition.block.conditionalRules?.[0]).toMatchObject({
      condition: { operator: "equals", value: yesValue },
    });
  });

  it("speichert gemeinsamen Multi-Select-Ausgabetext getrennt von den Optionsausgaben", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Anforderung Facharzt",
      blockType: "list",
      sharedDocumentationText: "Wir bitten um Übermittlung folgender Unterlagen bzw. Informationen:",
      options: [
        { value: "befund", label: "Befund / Epikrise", documentationText: "Befund / Epikrise" },
        { value: "medikation", label: "Medikationsplan", documentationText: "Medikationsplan" },
        { value: "therapie", label: "Therapieempfehlung", documentationText: "Therapieempfehlung" },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(definition.questions[0].sharedDocumentationText).toBe("Wir bitten um Übermittlung folgender Unterlagen bzw. Informationen:");

    const question = definition.questions[0];
    const optionValues = question.options?.map((option) => typeof option === "string" ? option : option.value) ?? [];
    const document = buildSemanticMedicalRecordDocument({
      answers: { [question.id]: optionValues.slice(0, 2).join(", ") },
      selected_block_ids: [definition.block.id],
      frozenBlocks: resolvePracticeDocumentationBlocks([{ definition }]),
      internalWorkflowId: null,
    });
    const contentItems = document.sections.flatMap((section) => section.items)
      .filter((item) => item.type !== "heading");
    expect(contentItems).toEqual([
      expect.objectContaining({ type: "bodyText", text: "Wir bitten um Übermittlung folgender Unterlagen bzw. Informationen:" }),
      expect.objectContaining({ type: "listItem", text: "Befund / Epikrise" }),
      expect.objectContaining({ type: "listItem", text: "Medikationsplan" }),
    ]);
  });

  it("gibt Auswahltexte optional als einen Absatz und nur bei Auswahl mit Einleitung aus", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Anforderung Facharzt",
      blockType: "list",
      documentationItemType: "bodyText",
      sharedDocumentationText: "Wir bitten um Übermittlung:",
      options: [
        { value: "befund", label: "Befund", documentationText: "Befund / Epikrise" },
        { value: "medikation", label: "Medikation", documentationText: "Medikationsplan" },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(definition.block.documentationItemType).toBe("bodyText");
    const question = definition.questions[0]!;
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const values = question.options?.map((option) => typeof option === "string" ? option : option.value) ?? [];
    const render = (answer: string) => buildSemanticMedicalRecordDocument({
      answers: { [question.id]: answer },
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    }).sections.flatMap((section) => section.items);

    const oneSelection = render(values[0]!);
    expect(oneSelection.filter((item) => item.type !== "heading")).toEqual([
      expect.objectContaining({ type: "bodyText", text: "Wir bitten um Übermittlung: Befund / Epikrise" }),
    ]);

    const multipleSelections = render(`${values[1]}, ${values[0]}`);
    expect(multipleSelections.filter((item) => item.type !== "heading")).toEqual([
      expect.objectContaining({ type: "bodyText", text: "Wir bitten um Übermittlung: Medikationsplan Befund / Epikrise" }),
    ]);
    expect(multipleSelections.filter((item) => item.type === "heading" && item.text !== definition.block.label)).toHaveLength(0);

    const noSelection = render("");
    expect(noSelection.filter((item) => item.type !== "heading")).toHaveLength(0);
    expect(noSelection.some((item) => item.text === "Wir bitten um Übermittlung:")).toBe(false);
  });

  it("baut einen generischen Repeatable-Baustein mit instanzlokalen Regeln und unbegrenztem neuen Limit", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Kontaktverlauf",
      blockType: "repeatable",
      additionalFields: [
        { id: "zeit", label: "Zeit", type: "time", required: true },
        { id: "art", label: "Art", type: "select", options: [{ value: "telefon", label: "Telefon" }, { value: "mail", label: "E-Mail" }], required: true },
        { id: "themen", label: "Themen", type: "multi_select", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], documentationSegments: [{ kind: "text", text: "Themen: " }, { kind: "answerRef", fieldId: "themen" }] },
        { id: "notiz", label: "Notiz", type: "textarea", showForFieldId: "art", showForOptionValues: ["telefon"], documentationText: "Telefonischer Kontakt." },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    expect(definition.questions).toHaveLength(1);
    expect(definition.questions[0]).toEqual(expect.objectContaining({ type: "repeatable_group", maxEntries: undefined }));
    expect(definition.questions[0].groupSchema?.map((field) => field.type)).toEqual(["time", "select", "multi_select", "textarea"]);
    expect(definition.questions[0].groupSchema?.[3]).toEqual(expect.objectContaining({ conditionalOn: "art", conditionalValue: "telefon", documentationText: "Telefonischer Kontakt." }));
  });

  it("wandelt label-only Repeatable-Ausgabetexte in feldwertauflösende Segmente um", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Facharztkontakte",
      blockType: "repeatable",
      additionalFields: [
        { id: "fachrichtung", label: "Fachrichtung", type: "text", documentationText: "Fachrichtung:" },
        { id: "name", label: "Name", type: "text", documentationText: "Name" },
        { id: "notiz", label: "Notiz", type: "textarea", documentationText: "Individuelle fachliche Notiz." },
      ],
    });
    const fields = definition.questions[0]?.groupSchema ?? [];

    expect(fields[0]).toEqual(expect.objectContaining({
      documentationText: undefined,
      documentationSegments: [
        { kind: "text", text: "Fachrichtung: " },
        { kind: "fieldRef", fieldKey: fields[0]?.key },
      ],
    }));
    expect(fields[1]).toEqual(expect.objectContaining({
      documentationText: undefined,
      documentationSegments: [
        { kind: "text", text: "Name: " },
        { kind: "fieldRef", fieldKey: fields[1]?.key },
      ],
    }));
    expect(fields[2]).toEqual(expect.objectContaining({ documentationText: "Individuelle fachliche Notiz." }));
    expect(fields[2]?.documentationSegments).toBeUndefined();
  });

  it("gruppiert wiederholte Detailangaben kompakt ohne technische Eintragsnummern", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Facharzt/Praxis",
      blockType: "repeatable",
      additionalFields: [
        { id: "fachrichtung", label: "Fachrichtung", type: "text" },
        { id: "praxis", label: "Praxis", type: "text" },
      ],
    });
    const question = definition.questions[0];
    const document = buildSemanticMedicalRecordDocument({
      answers: { [question.id]: JSON.stringify([
        { fachrichtung: "Orthopädie", praxis: "Praxis A" },
        { fachrichtung: "Kardiologie", praxis: "Praxis B" },
      ]) },
      selected_block_ids: [definition.block.id],
      frozenBlocks: resolvePracticeDocumentationBlocks([{ definition }]),
      internalWorkflowId: null,
    });
    const detailItems = document.sections.flatMap((section) => section.items)
      .filter((item) => item.type === "listItem");
    expect(detailItems).toEqual([
      expect.objectContaining({ text: "Fachrichtung: Orthopädie\nPraxis: Praxis A" }),
      expect.objectContaining({ text: "Fachrichtung: Kardiologie\nPraxis: Praxis B" }),
    ]);
    expect(buildStructuredAppXml(document)).not.toMatch(/\d+\. Eintrag/);
  });

  it("gibt den Einschränkungstext des Sport-/Schwimmblocks genau einmal aus", async () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Teilnahme – Einschränkungen",
      blockType: "text",
      text: "Einschränkungen der Teilnahme",
      documentationSegments: [
        { kind: "answerRef", fieldId: "__primary" },
        { kind: "text", text: "." },
      ],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const question = definition.questions[0]!;
    const answer = "Synthetische Einschränkung: Belastung nur nach ärztlicher Rücksprache";
    const answers = { [question.id]: answer };
    const document = buildSemanticMedicalRecordDocument({
      answers,
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    });
    const semanticText = document.sections.flatMap((section) => section.items).map((item) => item.text).join("\n");
    const xml = buildStructuredAppXml(document);
    const pdf = await buildQuestionnairePdfBytes({
      patient_reference: null,
      submitted_at: new Date("2026-09-23T10:00:00.000Z"),
      submitted_by: "audit",
      selected_block_ids: [definition.block.id],
      deduplicated_questions: [question],
      answers,
      source: "audit",
      session_kind: "internal_documentation",
      internal_workflow_id: null,
      practice_form: null,
      frozen_blocks: frozenBlocks,
    }, {
      title: "Audit",
      referenceLabel: "Referenz",
      blockCatalog: {},
    });
    const pdfText = await extractPdfText(pdf.bytes);

    expect(semanticText).toContain("Teilnahme – Einschränkungen");
    expect(semanticText).toContain(`${answer}.`);
    expect(semanticText.match(/Einschränkungen/g)).toHaveLength(1);
    expect(semanticText).not.toContain("Hinweis: Einschränkungen:");
    expect(xml).toContain("Teilnahme – Einschränkungen");
    expect(xml).toContain(`${answer}.`);
    expect(xml).not.toContain("Hinweis: Einschränkungen:");
    expect(pdfText).toContain("Teilnahme");
    expect(pdfText).toContain("Einschränkungen");
    expect(pdfText).toContain("Belastung nur nach ärztlicher Rücksprache");
    expect(pdfText).not.toContain("Hinweis: Einschränkungen:");
  });

  it("führt Repeatable-Text, Auswahl, Datum und Monat durch SemanticDocument, XML v2 und PDF", async () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Roundtrip-Prüfung",
      blockType: "repeatable",
      additionalFields: [
        { id: "text", label: "Text", type: "text", documentationText: "Text:" },
        { id: "status", label: "Status", type: "select", options: [{ value: "open", label: "Offen" }], documentationText: "Status:" },
        { id: "topics", label: "Themen", type: "multi_select", options: [{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }], documentationText: "Themen:" },
        { id: "date", label: "Datum", type: "date", documentationText: "Datum:" },
        { id: "month", label: "Monat", type: "month", documentationText: "Monat:" },
      ],
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const question = definition.questions[0]!;
    const answers = {
      [question.id]: JSON.stringify([
        { text: "AUDIT_A_TEXT", status: "open", topics: "a, b", date: "2026-09-23", month: "2026-09" },
        { text: "AUDIT_B_TEXT", status: "open", topics: "b", date: "2026-09-24", month: "2026-10" },
      ]),
    };
    const document = buildSemanticMedicalRecordDocument({
      answers,
      selected_block_ids: [definition.block.id],
      frozenBlocks,
      internalWorkflowId: null,
    });
    const semanticText = document.sections.flatMap((section) => section.items).map((item) => item.text).join("\n");
    const xml = buildStructuredAppXml(document);
    const pdf = await buildQuestionnairePdfBytes({
      patient_reference: null,
      submitted_at: new Date("2026-09-23T10:00:00.000Z"),
      submitted_by: "audit",
      selected_block_ids: [definition.block.id],
      deduplicated_questions: [question],
      answers,
      source: "audit",
      session_kind: "internal_documentation",
      internal_workflow_id: null,
      practice_form: null,
      frozen_blocks: frozenBlocks,
    }, {
      title: "Audit",
      referenceLabel: "Referenz",
      blockCatalog: {},
    });
    const pdfText = await extractPdfText(pdf.bytes);
    const expected = [
      "AUDIT_A_TEXT", "Offen", "Alpha, Beta", "23.09.2026", "09/2026",
      "AUDIT_B_TEXT", "Beta", "24.09.2026", "10/2026",
    ];

    for (const value of expected) {
      expect(semanticText).toContain(value);
      expect(xml).toContain(value);
      expect(pdfText).toContain(value);
    }
    expect(semanticText.match(/AUDIT_[AB]_TEXT/g)).toEqual(["AUDIT_A_TEXT", "AUDIT_B_TEXT"]);
    expect(semanticText).not.toContain("Status: open");
    expect(semanticText).not.toContain("Themen: a");
    expect(xml.match(/Status: Offen/g)).toHaveLength(2);
    expect(xml.match(/Datum: \d{2}\.\d{2}\.2026/g)).toHaveLength(2);
    expect(xml.match(/Monat: \d{2}\/2026/g)).toHaveLength(2);
  });

  it("validiert instanzlokale Uhrzeit und Auswahlwerte", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Termin",
      blockType: "repeatable",
      additionalFields: [
        { id: "zeit", label: "Zeit", type: "time", required: true },
        { id: "art", label: "Art", type: "select", options: [{ value: "vorort", label: "Vor Ort" }] },
      ],
    });
    const frozen = resolvePracticeDocumentationBlocks([{ definition }]);
    const { validateFrozenAnswers } = require("@/lib/questionnaire/validateFrozenAnswers") as typeof import("@/lib/questionnaire/validateFrozenAnswers");
    expect(validateFrozenAnswers({ [definition.questions[0].id]: JSON.stringify([{ zeit: "23:59", art: "vorort" }]) }, frozen).ok).toBe(true);
    expect(validateFrozenAnswers({ [definition.questions[0].id]: JSON.stringify([{ zeit: "24:00", art: "vorort" }]) }, frozen).ok).toBe(false);
    expect(validateFrozenAnswers({ [definition.questions[0].id]: JSON.stringify([{ zeit: "12:00", art: "falsch" }]) }, frozen).ok).toBe(false);
  });

  it("validiert Monatswerte strikt für Haupt- und Wiederholungsfelder", () => {
    const monthDefinition = buildPracticeDocumentationBlockDefinition({
      title: "Behandlungsbeginn",
      blockType: "month",
      required: false,
    });
    const monthFrozen = resolvePracticeDocumentationBlocks([{ definition: monthDefinition }]);
    const { validateFrozenAnswers } = require("@/lib/questionnaire/validateFrozenAnswers") as typeof import("@/lib/questionnaire/validateFrozenAnswers");

    for (const value of ["2024-03", ""]) {
      expect(validateFrozenAnswers({ [monthDefinition.questions[0].id]: value }, monthFrozen).ok).toBe(true);
    }
    for (const value of ["2024-00", "2024-13", "03/2024", "2024-03-01", "24-03", "2024-3", "2024-03x"]) {
      expect(validateFrozenAnswers({ [monthDefinition.questions[0].id]: value }, monthFrozen).ok).toBe(false);
    }
    const requiredDefinition = buildPracticeDocumentationBlockDefinition({
      title: "Pflichtbeginn",
      blockType: "month",
      required: true,
    });
    const requiredFrozen = resolvePracticeDocumentationBlocks([{ definition: requiredDefinition }]);
    expect(validateFrozenAnswers({ [requiredDefinition.questions[0].id]: "" }, requiredFrozen).ok).toBe(false);
    expect(validateFrozenAnswers({ [requiredDefinition.questions[0].id]: "2024-03" }, requiredFrozen).ok).toBe(true);

    const repeatableDefinition = buildPracticeDocumentationBlockDefinition({
      title: "Verläufe",
      blockType: "repeatable",
      additionalFields: [{ id: "beginn", label: "Beginn", type: "month", required: true }],
    });
    const repeatableFrozen = resolvePracticeDocumentationBlocks([{ definition: repeatableDefinition }]);
    const repeatableId = repeatableDefinition.questions[0].id;
    expect(validateFrozenAnswers({ [repeatableId]: JSON.stringify([{ beginn: "2024-03" }]) }, repeatableFrozen).ok).toBe(true);
    expect(validateFrozenAnswers({ [repeatableId]: JSON.stringify([{ beginn: "2024-13" }]) }, repeatableFrozen).ok).toBe(false);
    expect(validateFrozenAnswers({ [repeatableId]: "" }, repeatableFrozen).ok).toBe(true);
  });

  it("friert einen neuen Month-Fragetyp ein und liest alte Definitionen weiter", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Behandlungsbeginn",
      blockType: "month",
    });
    const frozen = resolvePracticeDocumentationBlocks([{ definition }]);
    expect(frozen[0]?.questions[0]?.type).toBe("month");

    const legacy = parsePracticeDocumentationBlockDefinition({
      schemaVersion: 1,
      visibleType: "text",
      block: { id: "practice_block_legacy", label: "Legacy", displayOrder: 0, questionIds: ["practice_question_legacy"] },
      questions: [{ id: "practice_question_legacy", text: "Legacy", type: "textarea", required: false }],
    });
    expect(legacy.questions[0]?.type).toBe("textarea");
    expect(legacy.outputVariants).toBeUndefined();
  });

  it("speichert Ausgabevarianten je Auswahlwert mit Freitext- und Bedingungsreferenzen", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Vorstellungszweck",
      blockType: "selection",
      options: [
        { value: "followup", label: "Verlaufskontrolle", documentationText: "Standardtext Verlauf." },
        { value: "review", label: "Befundabgleich", documentationText: "Standardtext Abgleich." },
      ],
      additionalFields: [
        { id: "zeitmodus", label: "Zeitpunkt", type: "select", options: [{ value: "date", label: "Termin" }, { value: "open", label: "Noch offen" }], showForOptionValues: ["followup"] },
        { id: "termin", label: "Terminangabe", type: "text", showForFieldId: "zeitmodus", showForOptionValues: ["date"] },
        { id: "frage", label: "Fragestellung", type: "textarea", showForOptionValues: ["review"] },
      ],
      outputVariants: {
        facharztbrief: {
          optionTexts: {
            __primary: {
              followup: {
                documentationText: "",
                documentationSegments: [
                  { kind: "text", text: "Wir bitten um Beurteilung des Verlaufs" },
                  { kind: "conditional", fieldId: "zeitmodus", optionValue: "date", segments: [
                    { kind: "text", text: " zum " },
                    { kind: "answerRef", fieldId: "termin" },
                  ] },
                  { kind: "text", text: "." },
                ],
              },
              review: { documentationText: "Wir bitten um Befundabgleich." },
            },
          },
          fieldTexts: {
            frage: {
              documentationSegments: [
                { kind: "text", text: "Fragestellung: " },
                { kind: "answerRef", fieldId: "frage" },
              ],
            },
          },
        },
        patientenbrief: {
          optionTexts: {
            __primary: {
              followup: { documentationText: "Bitte vereinbaren Sie den besprochenen Kontrolltermin." },
            },
          },
        },
        krankenblatt: {},
      },
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const reopened = parsePracticeDocumentationBlockDefinition(definition);

    expect(reopened.outputVariants).toEqual(validation.value.outputVariants);
    expect(reopened.questions[0]?.options?.map((option) => typeof option === "string" ? option : option.documentationText))
      .toEqual(["Standardtext Verlauf.", "Standardtext Abgleich."]);
    expect(reopened.outputVariants?.facharztbrief?.optionTexts?.__primary?.followup?.documentationSegments)
      .toEqual(validation.value.outputVariants?.facharztbrief?.optionTexts?.__primary?.followup?.documentationSegments);
    expect(reopened.outputVariants?.krankenblatt).toEqual({});
    expect(reopened.outputVariants?.patientenbrief?.optionTexts?.__primary?.review).toBeUndefined();
  });

  it("dupliziert Definitionen verlustfrei und erzeugt für identische Antworten identische Ausgabetexte", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Vorstellungszweck",
      blockType: "selection",
      options: [
        { value: "followup", label: "Verlaufskontrolle", documentationText: "Standardtext Verlauf." },
        { value: "review", label: "Befundabgleich", documentationText: "Standardtext Abgleich." },
      ],
      additionalFields: [
        { id: "zeitmodus", label: "Zeitpunkt", type: "select", options: [{ value: "date", label: "Termin" }, { value: "open", label: "Noch offen" }], showForOptionValues: ["followup"] },
        { id: "termin", label: "Terminangabe", type: "text", showForFieldId: "zeitmodus", showForOptionValues: ["date"] },
      ],
      outputVariants: {
        facharztbrief: {
          optionTexts: {
            __primary: {
              followup: {
                documentationSegments: [
                  { kind: "text", text: "Verlaufskontrolle" },
                  { kind: "conditional", fieldId: "zeitmodus", optionValue: "date", segments: [
                    { kind: "text", text: " am " },
                    { kind: "answerRef", fieldId: "termin" },
                  ] },
                  { kind: "text", text: "." },
                ],
              },
            },
          },
        },
        patientenbrief: {
          optionTexts: { __primary: { followup: { documentationText: "Bitte vereinbaren Sie den besprochenen Kontrolltermin." } } },
        },
        krankenblatt: {
          fieldTexts: { termin: { documentationSegments: [
            { kind: "text", text: "Kontrolltermin: " },
            { kind: "answerRef", fieldId: "termin" },
          ] } },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const original = buildPracticeDocumentationBlockDefinition(validation.value);
    const copy = clonePracticeDocumentationBlockDefinition(original);
    const originalAnswers = ["followup", "date", "15.02.2027"];
    const copyAnswers = Object.fromEntries(copy.questions.map((question, index) => [question.id, originalAnswers[index]]));
    const originalAnswerMap = Object.fromEntries(original.questions.map((question, index) => [question.id, originalAnswers[index]]));
    const project = (definition: PracticeDocumentationBlockDefinition, answers: Record<string, string>, outputVariantId: string) => {
      const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }], [
        { blockId: definition.block.id, section: 1, order: 0 },
      ]);
      return buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId }).noteText;
    };

    expect(copy.block.id).not.toBe(original.block.id);
    expect(copy.block.label).toBe(original.block.label);
    expect(copy.questions.map(({ id }) => id)).not.toEqual(original.questions.map(({ id }) => id));
    expect(copy.block.conditionalRules?.[0]?.targetId).toBe(copy.questions[1]?.id);
    expect(copy.block.conditionalRules?.[0]?.condition).toMatchObject({
      target: { kind: "question", questionId: copy.questions[0]?.id },
    });
    for (const variantId of ["facharztbrief", "patientenbrief", "krankenblatt"]) {
      expect(project(copy, copyAnswers, variantId)).toBe(project(original, originalAnswerMap, variantId));
    }
  });

  it("vergibt neue Repeatable-Feldschlüssel und remappt Bedingungen und Ausgabevarianten", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Verlaufseintrag",
      blockType: "repeatable",
      additionalFields: [
        { id: "status", label: "Status", type: "select", options: [{ value: "planned", label: "Geplant" }, { value: "done", label: "Durchgeführt" }] },
        { id: "date", label: "Datum", type: "date", showForFieldId: "status", showForOptionValues: ["done"] },
      ],
      outputVariants: {
        patientenbrief: {
          repeatableGroups: {
            __primary: {
              fieldTexts: { date: { documentationSegments: [
                { kind: "text", text: " am " },
                { kind: "answerRef", fieldId: "date" },
              ] } },
            },
          },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const original = buildPracticeDocumentationBlockDefinition(validation.value);
    const copy = parsePracticeDocumentationBlockDefinition(
      clonePracticeDocumentationBlockDefinition(original),
    );
    const originalSchema = original.questions[0]?.groupSchema ?? [];
    const copySchema = copy.questions[0]?.groupSchema ?? [];

    expect(copySchema.map(({ key }) => key)).not.toEqual(originalSchema.map(({ key }) => key));
    expect(copySchema[1]?.conditionalOn).toBe(copySchema[0]?.key);
    expect(copy.outputVariants?.patientenbrief?.repeatableGroups?.__primary?.fieldTexts)
      .toHaveProperty(copySchema[1]!.key);
    expect(copySchema[1]?.key).not.toBe(originalSchema[1]?.key);
  });

  it("lehnt unbekannte Auswahl- und Feldreferenzen in Ausgabevarianten ab", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Ausgabe",
      blockType: "selection",
      options: [{ value: "known", label: "Bekannt", documentationText: "Standard" }],
      outputVariants: {
        facharztbrief: {
          optionTexts: { __primary: { unknown: { documentationText: "Nicht zugeordnet" } } },
          fieldTexts: { missing: { documentationText: "Fremdes Feld" } },
        },
      },
    });

    expect(validation.ok).toBe(false);
  });

  it("wertet leere Ausgabevarianten nicht als vorhandene Formulierung", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Hinweis",
      blockType: "hint",
      text: "Festtext",
      outputVariants: {
        patientenbrief: {},
        krankenblatt: { documentationText: "" },
        facharztbrief: { documentationText: "Praxisformulierter Text" },
      },
    });

    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual(["facharztbrief"]);
  });

  it("unterscheidet vorhandenen Text, bewusst keine Ausgabe und fehlende Konfiguration", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Therapieempfehlung",
      blockType: "selection",
      options: [{ value: "requested", label: "Erbeten", documentationText: "Standardtext" }],
      outputVariants: {
        facharztbrief: {
          optionTexts: { __primary: { requested: { outputMode: "text", documentationText: "Bitte um Empfehlung." } } },
        },
        patientenbrief: {
          optionTexts: { __primary: { requested: { outputMode: "none" } } },
        },
        krankenblatt: {},
      },
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const reopened = parsePracticeDocumentationBlockDefinition(definition);
    expect(reopened.outputVariants?.facharztbrief?.optionTexts?.__primary?.requested).toMatchObject({
      outputMode: "text",
      documentationText: "Bitte um Empfehlung.",
    });
    expect(reopened.outputVariants?.patientenbrief?.optionTexts?.__primary?.requested).toEqual({ outputMode: "none" });
    expect(reopened.outputVariants?.krankenblatt?.optionTexts?.__primary?.requested).toBeUndefined();
    expect(getPracticeDocumentationConfiguredOutputVariantIds(reopened)).toEqual(["facharztbrief", "patientenbrief"]);
    expect(getPracticeDocumentationOutputVariantStatuses(reopened)).toEqual({
      facharztbrief: "configured",
      patientenbrief: "disabled",
      krankenblatt: "missing",
    });
  });

  it("wertet einzelne Nichtausgabe nicht als vollständige Optionsabdeckung", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Therapieempfehlung",
      blockType: "selection",
      options: [
        { value: "requested", label: "Erbeten", documentationText: "Standardtext" },
        { value: "not_requested", label: "Nicht erbeten", documentationText: "Standardtext" },
      ],
      outputVariants: {
        patientenbrief: {
          optionTexts: { __primary: { requested: { outputMode: "none" } } },
        },
      },
    });

    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual([]);
  });

  it("wertet Root-none nicht als vollständige Abdeckung unkonfigurierter Auswahloptionen", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Therapieempfehlung",
      blockType: "selection",
      options: [
        { value: "requested", label: "Erbeten", documentationText: "Standardtext" },
        { value: "not_requested", label: "Nicht erbeten", documentationText: "Standardtext" },
      ],
      outputVariants: {
        patientenbrief: {
          outputMode: "none",
          optionTexts: { __primary: { requested: { outputMode: "none" } } },
        },
      },
    });

    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual([]);
  });

  it("wertet ein einzelnes konfiguriertes Zusatzfeld nicht als vollständige Feldabdeckung", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Behandlung",
      blockType: "text",
      additionalFields: [
        { id: "current", label: "Aktuell", type: "text" },
        { id: "planned", label: "Geplant", type: "text" },
      ],
      outputVariants: {
        patientenbrief: {
          fieldTexts: { current: { outputMode: "none" } },
        },
      },
    });

    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual([]);
  });

  it("lehnt widersprüchliche oder inhaltsleere explizite Ausgabezustände ab", () => {
    const base = {
      title: "Therapieempfehlung",
      blockType: "selection",
      options: [{ value: "requested", label: "Erbeten", documentationText: "Standardtext" }],
    };
    for (const output of [
      { outputMode: "none", documentationText: "Nicht relevant" },
      { outputMode: "text", documentationText: "" },
    ]) {
      const validation = validatePracticeDocumentationBlock({
        ...base,
        outputVariants: { patientenbrief: { optionTexts: { __primary: { requested: output } } } },
      });
      expect(validation.ok).toBe(false);
    }
  });

  it("friert Ausgabeformulierungen samt stabilen Fragenreferenzen im Sitzungsblock ein", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Kontrolltermin",
      blockType: "selection",
      options: [{ value: "control", label: "Kontrolle", documentationText: "Standard" }],
      additionalFields: [{ id: "visit_date", label: "Termin", type: "text", showForOptionValues: ["control"] }],
      outputVariants: {
        patientenbrief: {
          optionTexts: {
            __primary: {
              control: {
                outputMode: "text",
                documentationSegments: [
                  { kind: "text", text: "Bitte kommen Sie am " },
                  { kind: "answerRef", fieldId: "visit_date" },
                ],
              },
            },
          },
        },
      },
    });
    const frozen = resolvePracticeDocumentationBlocks([{ definition }])[0];

    expect(frozen.documentationOutputVariants?.patientenbrief?.optionTexts?.[frozen.questions[0]!.id]?.control?.documentationSegments)
      .toEqual([
        { kind: "text", text: "Bitte kommen Sie am " },
        { kind: "answerRef", questionId: "visit_date" },
      ]);
    expect(frozen.documentationOutputVariants?.patientenbrief?.optionTexts?.[frozen.questions[0]!.id]?.control?.outputMode)
      .toBe("text");
    definition.outputVariants!.patientenbrief!.optionTexts!.__primary!.control!.documentationSegments![0] = {
      kind: "text",
      text: "Später geänderter Text",
    };
    expect(frozen.documentationOutputVariants?.patientenbrief?.optionTexts?.[frozen.questions[0]!.id]?.control?.documentationSegments?.[0])
      .toEqual({ kind: "text", text: "Bitte kommen Sie am " });
  });

  it("projiziert dieselben Antworten in unterschiedliche Varianten und lässt fehlende Optionen weg", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Kontrolltermin",
      blockType: "selection",
      options: [
        { value: "yes", label: "Ja", documentationText: "Standard Ja" },
        { value: "no", label: "Nein", documentationText: "Standard Nein" },
      ],
      additionalFields: [{ id: "termin", label: "Termin", type: "text", showForOptionValues: ["yes"] }],
      outputVariants: {
        facharztbrief: {
          optionTexts: {
            __primary: {
              yes: { documentationSegments: [
                { kind: "text", text: "Kontrolle am " },
                { kind: "conditional", fieldId: "__primary", optionValue: "yes", segments: [
                  { kind: "answerRef", fieldId: "termin" },
                ] },
              ] },
              no: {},
            },
          },
          fieldTexts: { termin: { documentationText: "Termin separat" } },
        },
        patientenbrief: {
          optionTexts: { __primary: { yes: { documentationText: "Bitte kommen Sie zum vereinbarten Termin." } } },
        },
        krankenblatt: {},
      },
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const primaryQuestionId = frozenBlocks[0]!.questions[0]!.id;
    const answers = { [primaryQuestionId]: "yes", termin: "10.04." };

    const specialist = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "facharztbrief" });
    const patient = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "patientenbrief" });
    const emptyOption = buildPracticeOutputProjection({
      answers: { [primaryQuestionId]: "no" },
      frozenBlocks,
      outputVariantId: "facharztbrief",
    });
    const emptyVariant = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "krankenblatt" });

    expect(specialist.noteText).toContain("Kontrolle am 10.04.");
    expect(specialist.compactText).toContain("Kontrolle am 10.04.");
    expect(specialist.compactText).not.toContain("Kontrolltermin");
    expect(specialist.noteText).not.toContain("Termin separat");
    expect(specialist.noteText).not.toContain("Standard Ja");
    expect(patient.noteText).toContain("Bitte kommen Sie zum vereinbarten Termin.");
    expect(patient.noteText).not.toContain("Kontrolle am");
    expect(emptyOption.noteText).not.toContain("Standard Nein");
    expect(emptyOption.semanticDocument.sections.flatMap((section) => section.items)).toHaveLength(0);
    expect(emptyVariant.semanticDocument.sections.flatMap((section) => section.items)).toHaveLength(0);
  });

  it("validiert Quelltyp, vollständige Optionsabdeckung und nicht-rekursive Variantenfragmente", () => {
    const listSegment = { kind: "selectedOptionList", fieldId: "__primary" };
    const base = {
      title: "Themen",
      blockType: "list",
      options: [
        { value: "sleep", label: "Schlaf", documentationText: "Standard Schlaf" },
        { value: "activity", label: "Aktivität", documentationText: "Standard Aktivität" },
      ],
    };
    const variant = (optionTexts: Record<string, unknown>) => ({
      patientenbrief: {
        documentationSegments: [{ kind: "text", text: "Besprochen: " }, listSegment, { kind: "text", text: "." }],
        optionTexts,
      },
    });

    expect(validatePracticeDocumentationBlock({
      ...base,
      outputVariants: variant({ __primary: { sleep: { documentationText: "Schlafqualität" } } }),
    }).ok).toBe(false);
    expect(validatePracticeDocumentationBlock({
      ...base,
      options: [
        { ...base.options[0], documentationSegments: [listSegment] },
        base.options[1],
      ],
    }).ok).toBe(false);
    expect(validatePracticeDocumentationBlock({
      ...base,
      outputVariants: variant({ __primary: {
        sleep: { documentationText: "Schlafqualität" },
        activity: { documentationSegments: [listSegment] },
      } }),
    }).ok).toBe(false);
    expect(validatePracticeDocumentationBlock({
      ...base,
      outputVariants: variant({ __primary: {
        sleep: { documentationText: "Schlafqualität" },
        activity: { outputMode: "none" },
      } }),
    }).ok).toBe(true);
    expect(validatePracticeDocumentationBlock({
      ...base,
      blockType: "selection",
      outputVariants: variant({ __primary: {
        sleep: { documentationText: "Schlafqualität" },
        activity: { documentationText: "Alltagsbelastbarkeit" },
      } }),
    }).ok).toBe(false);
  });

  it("projiziert variantenspezifische Aufzählungen für Primär- und Zusatzfelder ohne Dopplungen", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Beratung und Therapieziele",
      blockType: "list",
      options: [
        { value: "sleep", label: "Schlaf", documentationText: "Standard Schlaf" },
        { value: "activity", label: "Aktivität", documentationText: "Standard Aktivität" },
        { value: "excluded", label: "Nicht angesprochen", documentationText: "Standard ausgeschlossen" },
      ],
      additionalFields: [{
        id: "goals",
        label: "Therapieziele",
        type: "multi_select",
        options: [
          { value: "sleep_goal", label: "Schlaf verbessern" },
          { value: "activity_goal", label: "Aktivität steigern" },
        ],
        showForOptionValues: ["sleep"],
      }],
      outputVariants: {
        facharztbrief: {
          documentationSegments: [
            { kind: "text", text: "Beratungsthemen: " },
            { kind: "selectedOptionList", fieldId: "__primary" },
            { kind: "text", text: "." },
          ],
          optionTexts: { __primary: {
            sleep: { documentationText: "Schlafqualität" },
            activity: { documentationText: "Alltagsbelastbarkeit" },
            excluded: { outputMode: "none" },
          } },
        },
        patientenbrief: {
          documentationSegments: [
            { kind: "text", text: "Therapieziele: " },
            { kind: "selectedOptionList", fieldId: "goals" },
            { kind: "text", text: "." },
          ],
          optionTexts: { goals: {
            sleep_goal: { documentationText: "besser schlafen" },
            activity_goal: { documentationText: "Bewegung schrittweise steigern" },
          } },
        },
        krankenblatt: {
          documentationSegments: [
            { kind: "text", text: "Im Gespräch standen " },
            { kind: "selectedOptionList", fieldId: "__primary" },
            { kind: "text", text: " im Mittelpunkt." },
          ],
          optionTexts: { __primary: {
            sleep: { documentationText: "Schlaf" },
            activity: { documentationText: "Aktivität" },
            excluded: { documentationText: "Alltagsstruktur" },
          } },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const frozenBlocks = resolvePracticeDocumentationBlocks([{
      definition: buildPracticeDocumentationBlockDefinition(validation.value),
    }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    const answers = {
      [questionId]: "sleep, activity, excluded",
      goals: "sleep_goal, activity_goal",
    };
    const project = (outputVariantId: string) => buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId })
      .semanticDocument.sections.flatMap((section) => section.items)
      .filter((item) => item.type !== "heading")
      .map((item) => item.text);

    expect(project("facharztbrief")).toEqual(["Beratungsthemen: Schlafqualität und Alltagsbelastbarkeit."]);
    expect(project("patientenbrief")).toEqual(["Therapieziele: besser schlafen und Bewegung schrittweise steigern."]);
    expect(project("krankenblatt")).toEqual(["Im Gespräch standen Schlaf, Aktivität und Alltagsstruktur im Mittelpunkt."]);

    const incompleteFrozenBlocks = JSON.parse(JSON.stringify(frozenBlocks)) as typeof frozenBlocks;
    delete incompleteFrozenBlocks[0]!.documentationOutputVariants!.facharztbrief!.optionTexts![questionId]!.activity;
    const incompleteProjection = buildPracticeOutputProjection({
      answers,
      frozenBlocks: incompleteFrozenBlocks,
      outputVariantId: "facharztbrief",
    });
    expect(incompleteProjection.noteText).not.toContain("Beratungsthemen:");

    const excludedProjection = buildPracticeOutputProjection({
      answers: { [questionId]: "excluded", goals: "sleep_goal, activity_goal" },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    expect(excludedProjection.noteText).toBe("");
    expect(excludedProjection.semanticDocument.sections.flatMap((section) => section.items)).toHaveLength(0);
  });

  it("hält Aufzählungsfragmente und verbrauchte Optionen je wiederholbarem Eintrag getrennt", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Therapieziele je Eintrag",
      blockType: "repeatable",
      additionalFields: [{
        id: "goals",
        label: "Therapieziele",
        type: "multi_select",
        options: [
          { value: "sleep", label: "Schlaf" },
          { value: "activity", label: "Aktivität" },
        ],
      }],
      outputVariants: {
        patientenbrief: {
          repeatableGroups: { __primary: {
            fieldTexts: { goals: { documentationSegments: [
              { kind: "text", text: "Ziele: " },
              { kind: "selectedOptionList", fieldId: "goals" },
              { kind: "text", text: "." },
            ] } },
            optionTexts: { goals: {
              sleep: { documentationText: "besser schlafen" },
              activity: { documentationText: "mehr Bewegung" },
            } },
          } },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const frozenBlocks = resolvePracticeDocumentationBlocks([{
      definition: buildPracticeDocumentationBlockDefinition(validation.value),
    }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    const projection = buildPracticeOutputProjection({
      answers: { [questionId]: JSON.stringify([{ goals: "sleep, activity" }, { goals: "activity" }]) },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    const rows = projection.semanticDocument.sections.flatMap((section) => section.items)
      .filter((item) => item.type !== "heading");

    expect(rows.map((item) => item.text)).toEqual([
      "Ziele: besser schlafen und mehr Bewegung.",
      "Ziele: mehr Bewegung.",
    ]);
  });

  it("gibt bedingte Freitextfelder in Krankenblatt und Patientenbrief aus und lässt nicht sichtbare, leere und explizit ausgelassene Texte weg", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Kontrollplan",
      blockType: "selection",
      options: [
        { value: "selected", label: "Ausgewählt", documentationText: "Standard-Einleitung" },
        { value: "other", label: "Andere Auswahl", documentationText: "Andere Standardausgabe" },
      ],
      additionalFields: [
        { id: "detail", label: "Zusatzangabe", type: "textarea", showForOptionValues: ["selected"] },
        { id: "hidden", label: "Nicht sichtbare Angabe", type: "text", showForOptionValues: ["other"] },
        { id: "unanswered", label: "Unbeantwortete Angabe", type: "text", showForOptionValues: ["selected"] },
      ],
      outputVariants: {
        krankenblatt: {
          outputMode: "none",
          optionTexts: { __primary: { selected: { outputMode: "none" } } },
          fieldTexts: {
            detail: {
              outputMode: "text",
              documentationSegments: [
                { kind: "text", text: "Krankenblatt: " },
                { kind: "answerRef", fieldId: "detail" },
              ],
            },
            hidden: { documentationText: "Nicht sichtbarer gespeicherter Wert" },
            unanswered: { documentationText: "Nicht beantworteter Wert" },
          },
        },
        patientenbrief: {
          outputMode: "none",
          optionTexts: { __primary: { selected: { outputMode: "none" } } },
          fieldTexts: {
            detail: {
              outputMode: "text",
              documentationSegments: [
                { kind: "text", text: "Patientenbrief: " },
                { kind: "answerRef", fieldId: "detail" },
              ],
            },
            hidden: { documentationText: "Nicht sichtbarer gespeicherter Wert" },
            unanswered: { documentationText: "Nicht beantworteter Wert" },
          },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const primaryQuestionId = frozenBlocks[0]!.questions[0]!.id;
    expect(frozenBlocks[0]?.questions.map((question) => question.id)).toEqual([
      primaryQuestionId,
      "detail",
      "hidden",
      "unanswered",
    ]);
    expect(frozenBlocks[0]?.documentationOutputVariants?.krankenblatt?.fieldTexts).toHaveProperty("detail");
    const answers = {
      [primaryQuestionId]: "selected",
      detail: "Kontrolle in vier Wochen",
      hidden: "Verborgener Wert",
      unanswered: "",
    };
    const visibleQuestionIds = computeVisibleQuestionIds(
      frozenBlocks[0]!.conditionalRules,
      frozenBlocks[0]!.questions.map((question) => question.id),
      answers,
    );
    expect(visibleQuestionIds.has("detail")).toBe(true);
    expect(visibleQuestionIds.has("hidden")).toBe(false);

    for (const [variantId, expectedText] of [
      ["krankenblatt", "Krankenblatt: Kontrolle in vier Wochen"],
      ["patientenbrief", "Patientenbrief: Kontrolle in vier Wochen"],
    ] as const) {
      const projection = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: variantId });
      const xml = buildStructuredAppXml(projection.semanticDocument);

      expect(projection.outputStatus).toBe("text");
      expect(projection.compactText).toContain(expectedText);
      expect(projection.compactText).not.toContain("Standard-Einleitung");
      expect(projection.compactText).not.toContain("Verborgener Wert");
      expect(projection.compactText).not.toContain("Nicht beantworteter Wert");
      expect(xml).not.toContain("Standard-Einleitung");
      expect(xml).not.toContain("\u200B");
      expect(xml).toContain(expectedText);
    }
  });

  it("unterscheidet in der Projektion bewusst keine Ausgabe von fehlender Konfiguration", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Therapieempfehlung",
      blockType: "selection",
      options: [{ value: "requested", label: "Erbeten", documentationText: "Standardtext" }],
      outputVariants: {
        patientenbrief: {
          optionTexts: { __primary: { requested: { outputMode: "none" } } },
        },
        krankenblatt: {},
      },
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;

    const intentionallyOmitted = buildPracticeOutputProjection({
      answers: { [questionId]: "requested" },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    const unconfigured = buildPracticeOutputProjection({
      answers: { [questionId]: "requested" },
      frozenBlocks,
      outputVariantId: "krankenblatt",
    });

    expect(intentionallyOmitted.outputStatus).toBe("none");
    expect(intentionallyOmitted.compactText).toBe("");
    expect(unconfigured.outputStatus).toBe("unconfigured");
  });

  it("projiziert wiederholbare Felder je Variante und Eintrag ohne ausgeblendete gespeicherte Werte", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Arbeitsschritte",
      blockType: "repeatable",
      additionalFields: [
        { id: "step", label: "Schritt", type: "text" },
        {
          id: "status",
          label: "Status",
          type: "select",
          options: [{ value: "ready", label: "Bereit" }, { value: "delayed", label: "Zurückgestellt" }],
        },
        {
          id: "reason",
          label: "Grund",
          type: "select",
          options: [{ value: "include", label: "Einschluss" }, { value: "private", label: "Intern" }],
          showForFieldId: "status",
          showForOptionValues: ["delayed"],
        },
        {
          id: "extra",
          label: "Zusatz",
          type: "text",
          showForFieldId: "reason",
          showForOptionValues: ["include"],
        },
      ],
      outputVariants: {
        krankenblatt: {
          repeatableGroups: {
            __primary: {
              itemType: "status",
              fieldTexts: {
                step: { documentationSegments: [
                  { kind: "text", text: "Schritt: " },
                  { kind: "answerRef", fieldId: "step" },
                  { kind: "conditional", fieldId: "reason", optionValue: "include", segments: [
                    { kind: "text", text: " / Grund: " },
                    { kind: "answerRef", fieldId: "reason" },
                  ] },
                ] },
                reason: { outputMode: "none" },
                extra: { documentationSegments: [
                  { kind: "text", text: "Zusatz: " },
                  { kind: "answerRef", fieldId: "extra" },
                ] },
              },
              optionTexts: { status: {
                ready: { documentationText: "Bereit" },
                delayed: { documentationText: "Zurückgestellt" },
              } },
            },
          },
        },
        patientenbrief: {
          repeatableGroups: {
            __primary: {
              itemType: "bodyText",
              fieldTexts: {
                step: { documentationSegments: [
                  { kind: "text", text: "Für Sie: " },
                  { kind: "answerRef", fieldId: "step" },
                ] },
                reason: { outputMode: "none" },
                extra: { documentationSegments: [
                  { kind: "text", text: "Zusätzliche Angabe: " },
                  { kind: "answerRef", fieldId: "extra" },
                ] },
              },
              optionTexts: { status: {
                ready: { documentationText: "Der Schritt ist vorbereitet." },
                delayed: { documentationText: "Der Schritt ist noch offen." },
              } },
            },
          },
        },
        facharztbrief: {
          repeatableGroups: {
            __primary: {
              itemType: "listItem",
              fieldTexts: {
                step: { documentationSegments: [
                  { kind: "text", text: "Fachliche Einordnung: " },
                  { kind: "answerRef", fieldId: "step" },
                ] },
                reason: { outputMode: "none" },
                extra: { documentationSegments: [
                  { kind: "text", text: "Zusatz: " },
                  { kind: "answerRef", fieldId: "extra" },
                ] },
              },
              optionTexts: { status: {
                ready: { documentationText: "Status: bereit" },
                delayed: { documentationText: "Status: zurückgestellt" },
              } },
            },
          },
        },
      },
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = parsePracticeDocumentationBlockDefinition(
      buildPracticeDocumentationBlockDefinition(validation.value),
    );
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition))
      .toEqual(["krankenblatt", "patientenbrief", "facharztbrief"]);
    const answers = {
      [questionId]: JSON.stringify([
        { step: "Schritt A", status: "ready", reason: "include", extra: "GEHEIM_A" },
        { step: "Schritt B", status: "delayed", reason: "include", extra: "Details B" },
      ]),
    };

    const krankenblatt = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "krankenblatt" });
    const patientenbrief = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "patientenbrief" });
    const facharztbrief = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "facharztbrief" });
    const rows = (projection: typeof krankenblatt) => projection.semanticDocument.sections
      .flatMap((section) => section.items)
      .filter((item) => item.type !== "heading");

    expect(rows(krankenblatt)).toHaveLength(2);
    expect(rows(krankenblatt).map((item) => item.type)).toEqual(["status", "status"]);
    expect(rows(krankenblatt)[0]?.text).toContain("Schritt: Schritt A");
    expect(rows(krankenblatt)[0]?.text).toContain("Bereit");
    expect(rows(krankenblatt)[0]?.text).not.toContain("GEHEIM_A");
    expect(rows(krankenblatt)[0]?.text).not.toContain("Zusatz:");
    expect(rows(krankenblatt)[1]?.text).toContain("Schritt: Schritt B / Grund: Einschluss");
    expect(rows(krankenblatt)[1]?.text).toContain("Zusatz: Details B");
    expect(rows(patientenbrief).map((item) => item.type)).toEqual(["bodyText", "bodyText"]);
    expect(rows(patientenbrief)[0]?.text).toContain("Der Schritt ist vorbereitet.");
    expect(rows(patientenbrief)[1]?.text).toContain("Der Schritt ist noch offen.");
    expect(rows(facharztbrief).map((item) => item.type)).toEqual(["listItem", "listItem"]);
    expect(rows(facharztbrief)[1]?.text).toContain("Fachliche Einordnung: Schritt B");
    expect(rows(facharztbrief)[1]?.text).toContain("Zusatz: Details B");
  });

  it("gruppiert explizite Feldtexte unabhängig von der Auswahlreihenfolge", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Aufgaben",
      blockType: "repeatable",
      additionalFields: [
        { id: "task", label: "Aufgabe", type: "text" },
        { id: "team", label: "Team", type: "multi_select", disclosureLabel: "Weitere Angaben", options: [
          { value: "red", label: "Rot" }, { value: "blue", label: "Blau" },
        ] },
      ],
      outputVariants: { patientenbrief: { repeatableGroups: { __primary: {
        inheritInstanceTexts: true,
        itemType: "listItem",
        groupByFieldKeys: ["team"],
        fieldTexts: { team: { documentationSegments: [
          { kind: "text", text: "Beteiligt: " }, { kind: "selectedOptionList", fieldId: "team" },
        ] } },
        optionTexts: { team: { red: { documentationText: "Rot" }, blue: { documentationText: "Blau" } } },
      } } } },
    });
    const copy = clonePracticeDocumentationBlockDefinition(definition);
    const copiedField = copy.questions[0]!.groupSchema![1]!.key;
    expect(copiedField).not.toBe("team");
    expect(copy.questions[0]!.groupSchema![1]!.disclosureLabel).toBe("Weitere Angaben");
    expect(copy.outputVariants?.patientenbrief?.repeatableGroups?.__primary?.groupByFieldKeys).toEqual([copiedField]);
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition: parsePracticeDocumentationBlockDefinition(definition) }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    expect(frozenBlocks[0]!.questions[0]!.groupSchema![1]!.disclosureLabel).toBe("Weitere Angaben");
    expect(frozenBlocks[0]!.documentationOutputVariants!.patientenbrief!.repeatableGroups![questionId]!.groupByFieldKeys).toEqual(["team"]);
    const projection = buildPracticeOutputProjection({
      frozenBlocks,
      outputVariantId: "patientenbrief",
      answers: { [questionId]: JSON.stringify([
        { task: "Eins", team: "blue, red" }, { task: "Zwei", team: "red, blue" }, { task: "Drei", team: "blue" },
      ]) },
    });
    expect(projection.semanticDocument.sections.flatMap(({ items }) => items).filter(({ type }) => type !== "heading")).toEqual([
      { type: "bodyText", text: "Beteiligt: Rot und Blau" },
      { type: "listItem", text: "Aufgabe: Eins" },
      { type: "listItem", text: "Aufgabe: Zwei" },
      { type: "listItem", text: "Aufgabe: Drei\nBeteiligt: Blau" },
    ]);

    const expectUnchanged = (
      entries: Array<Record<string, string>>,
      configure?: (group: NonNullable<NonNullable<typeof frozenBlocks[number]["documentationOutputVariants"]>[string]["repeatableGroups"]>[string]) => void,
    ) => {
      const source = structuredClone(frozenBlocks);
      const group = source[0]!.documentationOutputVariants!.patientenbrief!.repeatableGroups![questionId]!;
      configure?.(group);
      const project = () => buildPracticeOutputProjection({
        frozenBlocks: source, outputVariantId: "patientenbrief", answers: { [questionId]: JSON.stringify(entries) },
      });
      const grouped = project();
      delete group.groupByFieldKeys;
      expect(grouped).toEqual(project());
    };
    expectUnchanged([{ task: "Eins" }, { task: "Zwei" }]);
    expectUnchanged([{ task: "Eins", team: "red, unbekannt" }, { task: "Zwei", team: "red, unbekannt" }]);
    expectUnchanged([{ task: "Eins", team: "red" }, { task: "Zwei", team: "blue" }], (group) => {
      group.optionTexts!.team!.blue = { documentationText: "Rot" };
    });
    expectUnchanged([{ task: "Eins", team: "red" }, { task: "Zwei", team: "red" }], (group) => {
      group.fieldTexts!.team!.documentationSegments!.push({ kind: "fieldRef", fieldKey: "task" });
    });
    expectUnchanged([{ task: "Eins", team: "red, blue" }, { task: "Zwei", team: "red, blue" }], (group) => {
      group.optionTexts!.team!.blue = { outputMode: "none" };
    });
  });

  it("übernimmt im gemeinsamen Modus Instanztexte und ersetzt sie ohne doppelte Feldausgaben", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Weiteres Vorgehen",
      blockType: "repeatable",
      additionalFields: [
        { id: "step", label: "Maßnahme", type: "text" },
        {
          id: "decision",
          label: "Entscheidung",
          type: "select",
          options: [{ value: "agreed", label: "Vereinbart" }, { value: "deferred", label: "Zurückgestellt" }],
        },
        {
          id: "barrier",
          label: "Hindernis",
          type: "text",
          showForFieldId: "decision",
          showForOptionValues: ["deferred"],
        },
        {
          id: "support",
          label: "Unterstützung",
          type: "multi_select",
          options: [{ value: "diga", label: "DiGA" }, { value: "counseling", label: "Beratung" }],
        },
      ],
      outputVariants: {
        patientenbrief: {
          repeatableGroups: {
            __primary: {
              inheritInstanceTexts: true,
              fieldTexts: {
                decision: {
                  documentationSegments: [
                    { kind: "text", text: "Entscheidung: " },
                    { kind: "answerRef", fieldId: "decision" },
                  ],
                },
                barrier: { outputMode: "none" },
              },
              optionTexts: {
                decision: { agreed: { documentationText: "Gemeinsam vereinbart" } },
                support: { diga: { documentationText: "DiGA empfohlen" } },
              },
            },
          },
        },
      },
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    const projection = buildPracticeOutputProjection({
      answers: {
        [questionId]: JSON.stringify([
          { step: "Arzttermin vereinbaren", decision: "agreed", barrier: "Verborgener Altwert", support: "diga, counseling" },
          { step: "Labor prüfen", decision: "deferred", barrier: "Noch kein Ergebnis" },
        ]),
      },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    const rows = projection.semanticDocument.sections.flatMap((section) => section.items)
      .filter((item) => item.type !== "heading");

    expect(frozenBlocks[0]?.documentationOutputVariants?.patientenbrief?.repeatableGroups?.[questionId]?.inheritInstanceTexts)
      .toBe(true);
    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual(["patientenbrief"]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.text).toBe([
      "Maßnahme: Arzttermin vereinbaren",
      "Entscheidung: Vereinbart",
      "DiGA empfohlen",
      "Unterstützung: Beratung",
    ].join("\n"));
    expect(rows[0]?.text).not.toContain("Gemeinsam vereinbart");
    expect(rows[0]?.text).not.toContain("Verborgener Altwert");
    expect(rows[1]?.text).toBe("Maßnahme: Labor prüfen\nEntscheidung: Zurückgestellt");
    expect(rows[1]?.text).not.toContain("Noch kein Ergebnis");
  });

  it("unterdrückt auch im Standardpfad Referenzen auf ausgeblendete gespeicherte Wiederholungswerte", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Arbeitsschritte",
      blockType: "repeatable",
      additionalFields: [
        {
          id: "visibility",
          label: "Sichtbarkeit",
          type: "select",
          options: [{ value: "show", label: "Anzeigen" }, { value: "hide", label: "Ausblenden" }],
        },
        {
          id: "hidden",
          label: "Detail",
          type: "text",
          showForFieldId: "visibility",
          showForOptionValues: ["show"],
        },
        {
          id: "note",
          label: "Notiz",
          type: "text",
          documentationSegments: [
            { kind: "text", text: "Verweis: " },
            { kind: "answerRef", fieldId: "hidden" },
          ],
        },
      ],
    });
    const schema = definition.questions[0]!.groupSchema!;
    const noteField = schema.find((field) => field.key === "note")!;

    expect(resolveRepeatableFieldDocumentation(noteField, {
      visibility: "hide",
      hidden: "GEHEIM",
      note: "Notizwert",
    }, schema)).toBeUndefined();
    expect(resolveRepeatableFieldDocumentation(noteField, {
      visibility: "show",
      hidden: "Sichtbar",
      note: "Notizwert",
    }, schema)).toBe("Verweis: Sichtbar");
  });

  it("formatiert wiederholbare Ja/Nein- und Mehrfachauswahlen und unterscheidet none von unconfigured", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Auswahlwerte",
      blockType: "repeatable",
      additionalFields: [
        { id: "confirmed", label: "Bestätigt", type: "yes_no" },
        {
          id: "topics",
          label: "Themen",
          type: "multi_select",
          options: [{ value: "alpha", label: "Alpha" }, { value: "beta", label: "Beta" }],
        },
        { id: "note", label: "Notiz", type: "text" },
      ],
      outputVariants: {
        patientenbrief: {
          repeatableGroups: {
            __primary: {
              fieldTexts: { note: { outputMode: "none" } },
              optionTexts: {
                confirmed: {
                  ja: { documentationText: "Bestätigt" },
                  nein: { documentationText: "Nicht bestätigt" },
                },
                topics: {
                  alpha: { documentationText: "Thema Alpha" },
                  beta: { documentationText: "Thema Beta" },
                },
              },
            },
          },
        },
        krankenblatt: { repeatableGroups: { __primary: {} } },
      },
    });
    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual(["patientenbrief"]);
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    const answers = { [questionId]: JSON.stringify([{ confirmed: "ja", topics: "alpha, beta", note: "Intern" }]) };

    const patient = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "patientenbrief" });
    const record = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "krankenblatt" });
    expect(patient.noteText).toContain("Bestätigt");
    expect(patient.noteText).toContain("Thema Alpha");
    expect(patient.noteText).toContain("Thema Beta");
    expect(patient.noteText).not.toContain("Intern");
    expect(patient.outputStatus).toBe("text");
    expect(record.compactText).toBe("");
    expect(record.outputStatus).toBe("unconfigured");
  });

  it("behandelt Feldschlüsseländerungen atomar und verhindert das Löschen referenzierter Wiederholungsfelder", () => {
    const state = {
      additionalFields: [
        {
          id: "choice",
          label: "Auswahl",
          type: "select" as const,
          options: [{ value: "selected", label: "Ausgewählt" }],
        },
        {
          id: "detail",
          label: "Detail",
          type: "text" as const,
          showForFieldId: "choice",
          showForOptionValues: ["selected"],
        },
      ],
      outputVariants: {
        patientenbrief: {
          repeatableGroups: {
            __primary: {
              fieldTexts: {
                choice: { documentationSegments: [{ kind: "answerRef" as const, fieldId: "choice" }] },
              },
              optionTexts: {
                choice: { selected: { documentationText: "Ausgewählt" } },
              },
            },
          },
        },
      },
    };
    const renamed = renamePracticeDocumentationAdditionalField(state, "choice", "new_choice");
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    expect(renamed.value.additionalFields[1]?.showForFieldId).toBe("new_choice");
    expect(renamed.value.outputVariants?.patientenbrief?.repeatableGroups?.__primary?.fieldTexts?.new_choice)
      .toEqual({ documentationSegments: [{ kind: "answerRef", fieldId: "new_choice" }] });
    expect(renamed.value.outputVariants?.patientenbrief?.repeatableGroups?.__primary?.optionTexts?.new_choice)
      .toEqual({ selected: { documentationText: "Ausgewählt" } });

    const blocked = removePracticeDocumentationAdditionalField(renamed.value, "new_choice");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain("Entfernen Sie zuerst");

    const removed = removePracticeDocumentationAdditionalField({
      additionalFields: [{ id: "unused", label: "Nicht verwendet", type: "text" }],
    }, "unused");
    expect(removed).toMatchObject({ ok: true, value: { additionalFields: [] } });
  });

  it("ordnet variantenspezifische Texte auch nach generierten Options-IDs korrekt zu", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Zweck der Überweisung",
      blockType: "selection",
      options: [{ label: "Fachärztliche Abklärung", documentationText: "Standardtext" }],
      outputVariants: {
        krankenblatt: {
          optionTexts: {
            __primary: {
              "Fachärztliche Abklärung": {
                documentationSegments: [
                  { kind: "text", text: "Abklärung veranlasst: " },
                  { kind: "answerRef", fieldId: "__primary" },
                  { kind: "text", text: "." },
                ],
              },
            },
          },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const question = frozenBlocks[0]!.questions[0]!;
    const selectedOption = question.options?.[0];
    expect(typeof selectedOption).toBe("object");
    if (!selectedOption || typeof selectedOption === "string") return;

    const projection = buildPracticeOutputProjection({
      answers: { [question.id]: selectedOption.value },
      frozenBlocks,
      outputVariantId: "krankenblatt",
    });

    expect(projection.noteText).toContain("Abklärung veranlasst:");
    expect(projection.noteText).not.toBe("");
  });

  it("behält Varianten-Options-IDs beim Ergänzen eines bestehenden Bausteins", () => {
    const existing = buildPracticeDocumentationBlockDefinition({
      title: "Vorstellungszweck",
      blockType: "selection",
      options: [{ value: "followup", label: "Verlaufskontrolle", documentationText: "Standard Verlauf" }],
    });
    const validation = validatePracticeDocumentationBlock({
      title: "Vorstellungszweck",
      blockType: "selection",
      options: [
        { value: "followup", label: "Verlaufskontrolle", documentationText: "Standard Verlauf" },
        { value: "review", label: "Befundabgleich", documentationText: "Standard Abgleich" },
      ],
      outputVariants: {
        facharztbrief: {
          optionTexts: { __primary: { review: { documentationText: "Bitte um Befundabgleich." } } },
        },
      },
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const updated = buildPracticeDocumentationBlockDefinition(validation.value, existing);
    expect(updated.questions[0]?.options?.map((option) => typeof option === "string" ? option : option.value))
      .toEqual(["followup", "review"]);
    expect(parsePracticeDocumentationBlockDefinition(updated).outputVariants?.facharztbrief?.optionTexts?.__primary?.review)
      .toEqual({ documentationText: "Bitte um Befundabgleich." });
  });

  it.each([
    ["text", { blockType: "text", text: "Eingabe" }],
    ["paragraph", { blockType: "paragraph", text: "Festtext" }],
    ["selection", { blockType: "selection", options: [{ label: "Ja", documentationText: "Standard Ja" }] }],
    ["measurement", { blockType: "measurement", unit: "kg" }],
    ["month", { blockType: "month" }],
    ["list", { blockType: "list", options: [{ label: "Punkt", documentationText: "Standard Punkt" }] }],
    ["hint", { blockType: "hint", text: "Hinweis" }],
    ["repeatable", { blockType: "repeatable", additionalFields: [{ id: "notiz", label: "Notiz", type: "text" }] }],
  ] as const)("unterstützt optionale Ausgabevarianten für Bausteintyp %s", (_label, blockInput) => {
    const validation = validatePracticeDocumentationBlock({
      title: "Variantenbaustein",
      ...blockInput,
      outputVariants: { patientenbrief: { documentationText: "Praxisdefinierter Text" } },
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(buildPracticeDocumentationBlockDefinition(validation.value).outputVariants)
      .toEqual({ patientenbrief: { documentationText: "Praxisdefinierter Text" } });
  });

  it("speichert frageeigene Segmente auch für eigenständige Textbausteine", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Behandlungshinweis",
      blockType: "text",
      text: "Hinweis",
      documentationSegments: [
        { kind: "text", text: "Dokumentiert: " },
        { kind: "answerRef", fieldId: "monat" },
      ],
      additionalFields: [{ id: "monat", label: "Monat", type: "month" }],
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const reopened = parsePracticeDocumentationBlockDefinition(definition);
    expect(reopened.questions[0]?.documentationSegments).toEqual([
      { kind: "text", text: "Dokumentiert: " },
      { kind: "answerRef", questionId: "monat" },
    ]);
    const frozen = resolvePracticeDocumentationBlocks([{ definition: reopened }]);
    expect(frozen[0]?.questions[0]?.documentationSegments).toEqual(reopened.questions[0]?.documentationSegments);
    expect(frozen[0]?.questions[1]?.type).toBe("month");
  });

  it.each([
    ["unbekannte Quellfrage", { id: "to", label: "Bis", type: "date", showForFieldId: "missing", showForOptionValues: ["date"] }],
    ["Vorwärtsreferenz", { id: "from", label: "Von", type: "date", showForFieldId: "end", showForOptionValues: ["date"] }],
  ])("lehnt %s bei Zusatzangaben ab", (_label, field) => {
    const validation = validatePracticeDocumentationBlock({
      title: "Ungültige Abhängigkeit",
      blockType: "selection",
      options: [{ label: "Reiseunfähig", documentationText: "Reiseunfähig" }],
      additionalFields: [
        field,
        { id: "end", label: "Ende", type: "select", options: [{ value: "date", label: "Bis Datum" }], showForOptionValues: ["Reiseunfähig"] },
      ],
    });
    expect(validation.ok).toBe(false);
  });

  it("akzeptiert mehrere Fragen in einer gespeicherten Definition und friert sie unabhängig ein", () => {
    const definition: PracticeDocumentationBlockDefinition = {
      schemaVersion: 1,
      visibleType: "measurement",
      block: {
        id: "practice_block_vitalwerte",
        label: "Vitalwerte",
        displayOrder: 0,
        questionIds: ["practice_question_gewicht", "practice_question_notiz"],
      },
      questions: [
        { id: "practice_question_gewicht", text: "Gewicht", type: "number", required: false, unit: "kg" },
        { id: "practice_question_notiz", text: "Zusatznotiz", type: "textarea", required: false },
      ],
    };
    expect(parsePracticeDocumentationBlockDefinition(definition).questions).toHaveLength(2);
    const frozen = resolvePracticeDocumentationBlocks([{ definition }], [
      { blockId: definition.block.id, section: 3, order: 0 },
    ]);
    definition.questions[0].text = "Verändert";

    expect(frozen[0]).toEqual(expect.objectContaining({ section: 3, order: 0 }));
    expect(frozen[0].questions.map(({ text }) => text)).toEqual(["Gewicht", "Zusatznotiz"]);
  });

  it("gibt kombinierte Vorlagen nach manueller Umsortierung in den deduplizierten Abschnitten aus", () => {
    const first = buildPracticeDocumentationBlockDefinition({
      title: "Erster Baustein",
      blockType: "hint",
      text: "Text A",
      outputVariants: { patientenbrief: { documentationText: "Text A" } },
    });
    const second = buildPracticeDocumentationBlockDefinition({
      title: "Zweiter Baustein",
      blockType: "hint",
      text: "Text B",
      outputVariants: { patientenbrief: { documentationText: "Text B" } },
    });
    const added = buildPracticeDocumentationBlockDefinition({
      title: "Ergänzter Baustein",
      blockType: "hint",
      text: "Text C",
      outputVariants: { patientenbrief: { documentationText: "Text C" } },
    });
    const firstTemplateLayout = [
      { blockId: first.block.id, section: 2 as const, order: 0 },
      { blockId: second.block.id, section: 2 as const, order: 1 },
    ];
    const manuallyReordered = moveInternalBlockPlacement(firstTemplateLayout, second.block.id, first.block.id);
    const combinedLayout = mergeInternalBlockPlacements(manuallyReordered, [
      { blockId: first.block.id, section: 1, order: 0 },
      { blockId: added.block.id, section: 3, order: 0 },
    ]);
    const frozenBlocks = resolvePracticeDocumentationBlocks(
      [{ definition: first }, { definition: second }, { definition: added }],
      combinedLayout,
    );
    const projection = buildPracticeOutputProjection({
      frozenBlocks,
      answers: {},
      outputVariantId: "patientenbrief",
    });
    const sectionTexts = projection.semanticDocument.sections.map((section) =>
      section.items.map(({ text }) => text),
    );

    expect(sectionTexts).toEqual([
      [],
      ["Zweiter Baustein", "Text B", "Erster Baustein", "Text A"],
      ["Ergänzter Baustein", "Text C"],
    ]);
    expect(projection.compactText.match(/Text A/g)).toHaveLength(1);
  });

  it("normalisiert, speichert und friert Ausgabeformat, Einleitung und Freitext-Eingabehinweise ein", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Maßnahmen",
      blockType: "repeatable",
      additionalFields: [
        { id: "measure", label: "Maßnahme", type: "textarea", helperText: "Stichpunkte genügen." },
      ],
      outputVariants: {
        patientenbrief: {
          outputFormat: "prose",
          introductionText: "Folgende Maßnahmen haben wir besprochen:",
          repeatableGroups: { __primary: { inheritInstanceTexts: true } },
        },
      },
    });

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const reopened = parsePracticeDocumentationBlockDefinition(definition);
    const frozen = resolvePracticeDocumentationBlocks([{ definition: reopened }]);
    const restored = parseFrozenBlocks(JSON.parse(JSON.stringify(frozen)));

    expect(reopened.questions[0]?.groupSchema?.[0]?.helperText).toBe("Stichpunkte genügen.");
    expect(restored?.[0]?.questions[0]?.groupSchema?.[0]?.helperText).toBe("Stichpunkte genügen.");
    expect(restored?.[0]?.documentationOutputVariants?.patientenbrief).toMatchObject({
      outputFormat: "prose",
      introductionText: "Folgende Maßnahmen haben wir besprochen:",
    });
    expect(validatePracticeDocumentationBlock({
      title: "Ungültige Variante",
      blockType: "text",
      outputVariants: { patientenbrief: { outputFormat: "paragraphs" } },
    }).ok).toBe(false);
  });

  it("verbindet Fließtext je Baustein, lässt Einleitungen bei leeren Inhalten weg und hält Wiederholungseinträge getrennt", () => {
    const validation = validatePracticeDocumentationBlock({
      title: "Maßnahmen",
      blockType: "repeatable",
      additionalFields: [
        { id: "measure", label: "Maßnahme", type: "textarea", helperText: "Stichpunkte genügen." },
        { id: "timeframe", label: "Zeitrahmen", type: "text" },
      ],
      outputVariants: {
        patientenbrief: {
          outputFormat: "prose",
          introductionText: "Folgende Maßnahmen haben wir besprochen:",
          repeatableGroups: { __primary: { inheritInstanceTexts: true } },
        },
      },
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    const answers = {
      [questionId]: JSON.stringify([
        { measure: "Rehabilitation empfohlen.\nSie sind noch unsicher.", timeframe: "individuell" },
        { measure: "Laboruntersuchung vereinbart.", timeframe: "innerhalb einer Woche" },
      ]),
    };
    const projection = buildPracticeOutputProjection({
      answers,
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    const items = projection.semanticDocument.sections.flatMap((section) => section.items);
    const contentItems = items.filter((item) => item.type !== "heading");
    const xml = buildStructuredAppXml(projection.semanticDocument);

    expect(contentItems).toEqual([
      { type: "bodyText", text: "Folgende Maßnahmen haben wir besprochen:" },
      { type: "bodyText", text: "Maßnahme: Rehabilitation empfohlen. Sie sind noch unsicher. Zeitrahmen: individuell" },
      { type: "bodyText", text: "Maßnahme: Laboruntersuchung vereinbart. Zeitrahmen: innerhalb einer Woche" },
    ]);
    expect(xml).toContain('<appExport version="2.0">');
    expect(xml).toContain('<item type="bodyText">Folgende Maßnahmen haben wir besprochen:</item>');
    expect(xml).toContain('<item type="bodyText">Maßnahme: Rehabilitation empfohlen. Sie sind noch unsicher. Zeitrahmen: individuell</item>');
    expect(xml).toContain('<item type="bodyText">Maßnahme: Laboruntersuchung vereinbart. Zeitrahmen: innerhalb einer Woche</item>');
    expect(xml).not.toContain("Stichpunkte genügen.");

    const emptyProjection = buildPracticeOutputProjection({
      answers: { [questionId]: "" },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    expect(emptyProjection.semanticDocument.sections.flatMap((section) => section.items)).toHaveLength(0);

    const legacyFrozenBlocks = structuredClone(frozenBlocks);
    delete legacyFrozenBlocks[0]!.documentationOutputVariants!.patientenbrief!.outputFormat;
    const legacyProjection = buildPracticeOutputProjection({
      answers,
      frozenBlocks: legacyFrozenBlocks,
      outputVariantId: "patientenbrief",
    });
    const legacyRows = legacyProjection.semanticDocument.sections.flatMap((section) => section.items)
      .filter((item) => item.type === "bodyText" && item.text.startsWith("Maßnahme:"));
    expect(legacyRows).toHaveLength(2);
    expect(legacyRows[0]?.text).toContain("\n");
  });

  it("führt im Fließtextmodus keine unterschiedlichen semantischen Ausgabetypen zusammen", () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Beratung",
      blockType: "list",
      documentationItemType: "listItem",
      options: [
        { value: "first", label: "Erster Punkt", documentationText: "Standard eins." },
        { value: "second", label: "Zweiter Punkt", documentationText: "Standard zwei." },
      ],
      outputVariants: {
        patientenbrief: {
          outputFormat: "prose",
          sharedDocumentationText: "Einleitender Fließtext.",
          optionTexts: {
            __primary: {
              first: { documentationText: "Erster Punkt." },
              second: { documentationText: "Zweiter Punkt." },
            },
          },
        },
      },
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const questionId = frozenBlocks[0]!.questions[0]!.id;
    const projection = buildPracticeOutputProjection({
      answers: { [questionId]: "first,second" },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    const contentItems = projection.semanticDocument.sections.flatMap((section) => section.items)
      .filter((item) => item.type !== "heading");

    expect(contentItems).toEqual([
      { type: "bodyText", text: "Einleitender Fließtext." },
      { type: "listItem", text: "Erster Punkt. Zweiter Punkt." },
    ]);
  });
});