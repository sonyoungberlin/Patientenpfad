import { parseMultiSelectValue } from "@/lib/questionnaire/multiSelect";
import type {
  SemanticDocument,
  SemanticDocumentItem,
} from "@/lib/questionnaire/appTextXml";
import {
  computeVisibleMedicalFieldIds,
  medicalFieldOptionValues,
  parseMedicalRepeatableAnswer,
} from "./conditions";
import type {
  MedicalAnswers,
  MedicalCatalog,
  MedicalField,
  MedicalCompositionBinding,
  MedicalModule,
  MedicalOutputRule,
  MedicalOutputSlot,
  MedicalOutputVariant,
} from "./types";

export type MedicalDocumentationProjection = {
  noteText: string;
  compactText: string;
  semanticDocument: SemanticDocument;
  textBySlot: Record<MedicalOutputSlot, string>;
};

function isPresent(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

function defaultItemType(field: MedicalField, rule: MedicalOutputRule): SemanticDocumentItem["type"] {
  if (rule.itemType) return rule.itemType;
  if (field.type === "number") return "measurement";
  if (field.type === "finding_state") return "status";
  if (field.type === "textarea" || field.type === "text") return "freeText";
  if (field.type === "repeatable_group" || field.type === "multi_select") return "listItem";
  return "bodyText";
}

function renderValue(
  field: Extract<MedicalField, { type: string }>,
  raw: string,
  rule: MedicalOutputRule,
): string | null {
  if (rule.kind === "value") {
    return rule.template
      .replaceAll("{{value}}", raw.trim())
      .replaceAll("{{label}}", field.label)
      .replaceAll("{{unit}}", field.type === "number" ? field.unit ?? "" : "");
  }
  if (rule.kind === "options") {
    const options = field.type === "multi_select"
      ? parseMultiSelectValue(raw, field.options?.map(({ id }) => id) ?? [])
      : [raw];
    const labelsById = new Map(
      ("options" in field ? field.options ?? [] : []).map(({ id, label }) => [id, label]),
    );
    const text = options
      .map((option) => rule.optionTexts?.[option] ?? labelsById.get(option))
      .filter((value): value is string => Boolean(value));
    if (text.length === 0) return null;
    const value = text.join(rule.separator ?? "; ");
    return rule.template
      ? rule.template.replaceAll("{{value}}", value).replaceAll("{{label}}", field.label)
      : value;
  }
  if (rule.kind === "findingState") {
    if (!medicalFieldOptionValues(field).includes(raw)) return null;
    return rule.stateTexts[raw as keyof typeof rule.stateTexts]?.replaceAll("{{label}}", field.label) ?? null;
  }
  return null;
}

function renderField(
  field: MedicalField,
  answers: MedicalAnswers,
  variant: MedicalOutputVariant,
): string | null {
  const raw = answers[field.id];
  if (!isPresent(raw)) return null;
  const rule = field.outputs[variant];
  if (!rule) return null;
  if (field.type !== "repeatable_group") return renderValue(field, raw, rule);
  if (rule.kind !== "repeatable") return null;

  const entries = parseMedicalRepeatableAnswer(raw);
  const renderedEntries = entries.flatMap((entry, index) => {
    const visibleFields = computeVisibleMedicalFieldIds(field.fields, entry);
    if (rule.template && rule.bindings) {
      const values = Object.fromEntries(
        Object.entries(rule.bindings).map(([name, binding]) => [
          name,
          renderCompositionBinding(binding, field.fields, entry, visibleFields),
        ]),
      );
      if (!Object.values(values).some((value) => value.trim() !== "")) return [];
      const composed = renderCompositionTemplate(rule.template, values);
      return composed.replace(/[.!?;:,\s]/gu, "")
        ? [composed.charAt(0).toLocaleUpperCase("de-DE") + composed.slice(1)]
        : [];
    }
    const values = field.fields.flatMap((child) => {
      if (!visibleFields.has(child.id)) return [];
      const text = renderField(child, entry, variant);
      return text ? [text.replace(/[.!?]\s*$/u, "")] : [];
    });
    if (values.length === 0) return [];
    const details = values.join(rule.separator ?? "; ");
    const prefix = rule.itemPrefix ? `${rule.itemPrefix} ${index + 1}: ` : "";
    return [`${prefix}${details}.`];
  });
  return renderedEntries.length ? renderedEntries.join("\n") : null;
}

function renderCompositionBinding(
  binding: MedicalCompositionBinding,
  fields: readonly MedicalField[],
  answers: MedicalAnswers,
  visibleFieldIds: ReadonlySet<string>,
): string {
  const fieldsById = new Map(fields.map((field) => [field.id, field]));
  const values = binding.fieldIds.flatMap((fieldId) => {
    if (!visibleFieldIds.has(fieldId)) return [];
    const field = fieldsById.get(fieldId);
    const raw = answers[fieldId];
    if (!field || !isPresent(raw)) return [];
    if (field.type === "number") return [raw.trim()];
    if (field.type === "multi_select") {
      return parseMultiSelectValue(
        raw,
        (field.options ?? []).map(({ id, label }) => ({ value: id, label })),
      ).flatMap((optionId) => {
        const option = field.options?.find(({ id }) => id === optionId);
        const text = binding.optionTexts?.[optionId] ?? option?.label;
        return text ? [text] : [];
      });
    }
    if (field.type === "finding_state") {
      if (!medicalFieldOptionValues(field).includes(raw)) return [];
      return [binding.optionTexts?.[raw] ?? field.label];
    }
    if ("options" in field) {
      const option = field.options?.find(({ id }) => id === raw);
      const text = binding.optionTexts?.[raw] ?? option?.label;
      return text ? [text] : [];
    }
    return [raw.trim()];
  });
  if (values.length === 0) return "";
  let value = values.join(binding.separator ?? "");
  if (binding.capitalize) value = value.charAt(0).toLocaleUpperCase("de-DE") + value.slice(1);
  return `${binding.prefix ?? ""}${value}${binding.suffix ?? ""}`;
}

function renderCompositionTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  const withOptionalSections = template.replace(
    /\[\[\?([a-z][a-z0-9]*)\]\]([\s\S]*?)\[\[\/\1\]\]/g,
    (_match, name: string, content: string) => values[name] ? content : "",
  );
  const rendered = withOptionalSections.replace(
    /\{\{([a-z][a-z0-9]*)\}\}/g,
    (_match, name: string) => values[name] ?? "",
  );
  return rendered
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/([,;:])\s*[,.]/g, "$1")
    .replace(/^[,;:\s]+/g, "")
    .replace(/\s+([.!?])/g, "$1")
    .trim();
}

function renderModuleItems(
  module: MedicalModule,
  answers: MedicalAnswers,
  variant: MedicalOutputVariant,
  visibleFieldIds: ReadonlySet<string>,
): SemanticDocumentItem[] {
  const compositionsByFirstField = new Map(
    (module.outputCompositions ?? []).flatMap((composition) => {
      const firstFieldId = composition.fieldIds.find((fieldId) =>
        module.fields.some((field) => field.id === fieldId),
      );
      return firstFieldId ? [[firstFieldId, composition] as const] : [];
    }),
  );
  const compositionFieldIds = new Set(
    (module.outputCompositions ?? []).flatMap(({ fieldIds }) => fieldIds),
  );
  const output: SemanticDocumentItem[] = [];
  for (const field of module.fields) {
    const composition = compositionsByFirstField.get(field.id);
    if (composition) {
      const values = Object.fromEntries(
        Object.entries(composition.bindings).map(([name, binding]) => [
          name,
          renderCompositionBinding(binding, module.fields, answers, visibleFieldIds),
        ]),
      );
      if (!Object.values(values).some((value) => value.trim() !== "")) continue;
      const text = renderCompositionTemplate(composition.template, values);
      if (text.replace(/[.!?;:,\s]/gu, "")) {
        output.push({
          type: composition.itemType ?? "bodyText",
          text: text.charAt(0).toLocaleUpperCase("de-DE") + text.slice(1),
        });
      }
    }
    if (compositionFieldIds.has(field.id) || !visibleFieldIds.has(field.id)) continue;
    const text = renderField(field, answers, variant);
    const rule = field.outputs[variant];
    if (text && rule) output.push({ type: defaultItemType(field, rule), text });
  }
  return output;
}

export function generateMedicalDocumentation(
  catalog: MedicalCatalog,
  selectedModuleIds: readonly string[],
  answers: MedicalAnswers,
  variant: MedicalOutputVariant = "krankenblatt",
): MedicalDocumentationProjection {
  const selectedIds = new Set(selectedModuleIds);
  const selectedModules = catalog.modules.filter((module) => selectedIds.has(module.id));
  const visibleFieldIds = computeVisibleMedicalFieldIds(
    selectedModules.flatMap(({ fields }) => fields),
    answers,
  );
  const sections: SemanticDocument["sections"] = [
    { slot: 1, items: [] },
    { slot: 2, items: [] },
    { slot: 3, items: [] },
  ];
  const compactParts: string[] = [];

  for (const module of selectedModules) {
    const items = renderModuleItems(module, answers, variant, visibleFieldIds);
    if (items.length === 0) continue;
    sections[module.outputSlot - 1].items.push(
      { type: "heading", text: module.label, headingLevel: 1 },
      ...items,
    );
    compactParts.push(...items.map(({ text }) => text));
  }

  const semanticDocument: SemanticDocument = {
    documentTitle: catalog.title,
    sections,
  };
  const textBySlot = Object.fromEntries(
    sections.map((section) => [
      section.slot,
      section.items.map(({ text }) => text).join("\n"),
    ]),
  ) as Record<MedicalOutputSlot, string>;
  const noteText = sections
    .flatMap((section) => section.items.map(({ text }) => text))
    .join("\n");
  return {
    noteText,
    compactText: compactParts.join("\n"),
    semanticDocument,
    textBySlot,
  };
}

export function semanticDocumentWithEditedSlots(
  projection: MedicalDocumentationProjection,
  editedTextBySlot: Partial<Record<MedicalOutputSlot, string>>,
): SemanticDocument {
  return {
    ...projection.semanticDocument,
    sections: projection.semanticDocument.sections.map((section) => {
      const editedText = editedTextBySlot[section.slot];
      if (editedText === undefined) return section;
      return {
        ...section,
        items: editedText.trim() ? [{ type: "bodyText", text: editedText }] : [],
      };
    }) as SemanticDocument["sections"],
  };
}

export function combineMedicalOutputSlots(
  textBySlot: Record<MedicalOutputSlot, string>,
): string {
  return ([1, 2, 3] as const)
    .map((slot) => textBySlot[slot].trim())
    .filter(Boolean)
    .join("\n");
}
