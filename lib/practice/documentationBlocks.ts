import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  DocumentationSegment,
  QuestionDefinition,
  QuestionOption,
  RepeatableDocumentationSegment,
  RepeatableGroupFieldDef,
  QuestionnaireBlock,
} from "@/lib/questionnaire/blockCatalog";
import type { Condition, ConditionGroup, ConditionalRule, ConditionOperator } from "@/lib/questionnaire/conditionalLogic";
import { buildFrozenBlocks, type FrozenBlock } from "@/lib/questionnaire/frozenBlocks";
import { getQuestionOptionValue } from "@/lib/questionnaire/questionOptions";
import { getInternalTemplatePlacements } from "@/lib/questionnaire/internalBlockLayout";
import { mapConditionalFieldList, type ConditionalFieldList, type SelectedOptionListOutput } from "@/lib/questionnaire/selectedOptionList";
import {
  configurationDeleteConflict,
  type ConfigurationDeleteResult,
} from "@/lib/configurationDeletion";

export const PRACTICE_DOCUMENTATION_BLOCK_SCHEMA_VERSION = 1;
export const PRACTICE_DOCUMENTATION_BLOCK_TITLE_MAX_LENGTH = 120;
export const PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH = 1000;

export type PracticeDocumentationBlockType =
  | "text"
  | "paragraph"
  | "selection"
  | "measurement"
  | "month"
  | "list"
  | "hint"
  | "repeatable";

export type PracticeDocumentationTemplateCategory = "documentation" | "profile";
export const PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS = [
  { id: "facharztbrief", label: "Facharztbrief" },
  { id: "patientenbrief", label: "Patientenbrief" },
  { id: "krankenblatt", label: "Krankenblatt" },
] as const;

export type PracticeDocumentationVariantOutputTextInput = {
  outputMode?: "text" | "none";
  documentationText?: string;
  documentationSegments?: PracticeDocumentationSegmentInput[];
};

export type PracticeDocumentationRepeatableVariantInput = {
  itemType?: Exclude<QuestionnaireBlock["documentationItemType"], "heading" | undefined>;
  inheritInstanceTexts?: boolean;
  groupByFieldKeys?: string[];
  fieldTexts?: Record<string, PracticeDocumentationVariantOutputTextInput>;
  optionTexts?: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>>;
};

export type PracticeDocumentationOutputVariantInput = PracticeDocumentationVariantOutputTextInput & {
  outputFormat?: "lines" | "prose";
  introductionText?: string;
  sharedDocumentationText?: string;
  fieldTexts?: Record<string, PracticeDocumentationVariantOutputTextInput>;
  optionTexts?: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>>;
  repeatableGroups?: Record<string, PracticeDocumentationRepeatableVariantInput>;
};

export type PracticeDocumentationBlockDefinition = {
  schemaVersion: typeof PRACTICE_DOCUMENTATION_BLOCK_SCHEMA_VERSION;
  visibleType: PracticeDocumentationBlockType;
  allowedTemplateCategories?: PracticeDocumentationTemplateCategory[];
  outputVariants?: Record<string, PracticeDocumentationOutputVariantInput>;
  block: QuestionnaireBlock;
  questions: QuestionDefinition[];
};

export type PracticeDocumentationOutputVariantStatus = "missing" | "configured" | "disabled";

export type PracticeDocumentationBlockSummary = {
  id: string;
  title: string;
  blockType: PracticeDocumentationBlockType;
  allowedTemplateCategories?: PracticeDocumentationTemplateCategory[];
  outputVariantStatuses?: Record<string, PracticeDocumentationOutputVariantStatus>;
};

function hasOutputVariantSegments(raw: unknown): boolean {
  return Array.isArray(raw) && raw.some((segment) => isRecord(segment) && (
    (segment.kind === "text" && typeof segment.text === "string" && Boolean(segment.text.trim())) ||
    segment.kind === "answerRef" ||
    segment.kind === "selectedOptionList" ||
    segment.kind === "conditionalFieldList" ||
    (segment.kind === "conditional" && hasOutputVariantSegments(segment.segments))
  ));
}

function hasOutputVariantText(raw: PracticeDocumentationVariantOutputTextInput): boolean {
  return Boolean(raw.documentationText?.trim()) || hasOutputVariantSegments(raw.documentationSegments);
}

function outputVariantEntries(variant: PracticeDocumentationOutputVariantInput): PracticeDocumentationVariantOutputTextInput[] {
  return [
    variant,
    ...Object.values(variant.fieldTexts ?? {}),
    ...Object.values(variant.optionTexts ?? {}).flatMap((options) => Object.values(options)),
    ...Object.values(variant.repeatableGroups ?? {}).flatMap((group) => [
      ...Object.values(group.fieldTexts ?? {}),
      ...Object.values(group.optionTexts ?? {}).flatMap((options) => Object.values(options)),
    ]),
  ];
}

export function getPracticeDocumentationOutputVariantIdsWithText(
  definition: PracticeDocumentationBlockDefinition,
): string[] {
  return Object.entries(definition.outputVariants ?? {}).flatMap(([variantId, variant]) => {
    const hasOutput = Boolean(variant.documentationText?.trim()) ||
      Boolean(variant.sharedDocumentationText?.trim()) ||
      (definition.visibleType === "repeatable" &&
        Object.values(variant.repeatableGroups ?? {}).some((group) => group.inheritInstanceTexts === true) &&
        definition.questions.some((question) => question.type === "repeatable_group" && (question.groupSchema?.length ?? 0) > 0)) ||
      outputVariantEntries(variant).some(hasOutputVariantText);
    return hasOutput ? [variantId] : [];
  });
}

export function getPracticeDocumentationConfiguredOutputVariantIds(
  definition: PracticeDocumentationBlockDefinition,
): string[] {
  return Object.entries(definition.outputVariants ?? {}).flatMap(([variantId, variant]) => {
    const rootHasText = hasOutputVariantText(variant);
    if (definition.visibleType === "repeatable") {
      const question = definition.questions.find((item) => item.type === "repeatable_group");
      const group = variant.repeatableGroups?.[question?.id ?? "__primary"] ??
        variant.repeatableGroups?.__primary;
      const fields = question?.groupSchema ?? [];
      const inheritsInstanceTexts = group?.inheritInstanceTexts === true && fields.length > 0;
      const groupCoverage = fields.length > 0 && fields.every((field) => {
        const fieldOutput = group?.fieldTexts?.[field.key];
        const fieldCovered = Boolean(fieldOutput && (
          fieldOutput.outputMode === "none" || fieldOutput.outputMode === "text" || hasOutputVariantText(fieldOutput)
        ));
        const optionValues = field.type === "select" || field.type === "multi_select"
          ? (field.options ?? []).map((option) => typeof option === "string" ? option : option.value)
          : field.type === "yes_no"
            ? ["ja", "nein"]
            : field.type === "checkbox"
              ? ["ja"]
              : [];
        if (optionValues.length === 0) return fieldCovered;
        const options = group?.optionTexts?.[field.key];
        const optionCovered = optionValues.every((optionValue) => {
          const output = options?.[optionValue];
          return Boolean(output && (
            output.outputMode === "none" || output.outputMode === "text" || hasOutputVariantText(output)
          ));
        });
        return fieldCovered || optionCovered;
      });
      const rootNoneOnly = variant.outputMode === "none" && !variant.repeatableGroups;
      return rootHasText || rootNoneOnly || inheritsInstanceTexts || groupCoverage ? [variantId] : [];
    }
    const questionsWithOptions = definition.questions.filter((question) => (question.options?.length ?? 0) > 0);
    const optionCoverage = questionsWithOptions.length > 0 && questionsWithOptions.every((question) => {
      const additionalIndex = definition.questions.findIndex((candidate) => candidate.id === question.id) - 1;
      const fieldKey = question.id === definition.questions[0]?.id
        ? "__primary"
        : Object.hasOwn(variant.optionTexts ?? {}, question.id)
          ? question.id
          : `__new_${additionalIndex}`;
      const configuredOptions = variant.optionTexts?.[fieldKey];
      return question.options!.every((option) => {
        const output = configuredOptions?.[getQuestionOptionValue(option)] ??
          (typeof option === "string" ? configuredOptions?.[option] : configuredOptions?.[option.label]);
        return Boolean(output && (
          output.outputMode === "none" || output.outputMode === "text" || hasOutputVariantText(output)
        ));
      });
    });
    const questionsWithoutOptions = definition.questions.slice(1).filter((question) => (question.options?.length ?? 0) === 0);
    const fieldCoverage = questionsWithoutOptions.length > 0 && questionsWithoutOptions.every((question) => {
      const fieldIndex = definition.questions.findIndex((candidate) => candidate.id === question.id) - 1;
      const fieldId = Object.hasOwn(variant.fieldTexts ?? {}, question.id) ? question.id : `__new_${fieldIndex}`;
      const output = variant.fieldTexts?.[fieldId];
      return Boolean(output && (
        output.outputMode === "none" || output.outputMode === "text" || hasOutputVariantText(output)
      ));
    });
    const hasDynamicContent = questionsWithOptions.length > 0 || questionsWithoutOptions.length > 0;
    const childCoverage = (!questionsWithOptions.length || optionCoverage) &&
      (!questionsWithoutOptions.length || fieldCoverage);
    const rootNoneOnly = variant.outputMode === "none" && !hasDynamicContent;
    const configured = rootHasText || rootNoneOnly || (hasDynamicContent && childCoverage);
    return configured ? [variantId] : [];
  });
}

export function getPracticeDocumentationOutputVariantStatuses(
  definition: PracticeDocumentationBlockDefinition,
): Record<string, PracticeDocumentationOutputVariantStatus> {
  const configuredIds = new Set(getPracticeDocumentationConfiguredOutputVariantIds(definition));
  const textIds = new Set(getPracticeDocumentationOutputVariantIdsWithText(definition));
  return Object.fromEntries(PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS.map(({ id }) => [
    id,
    !configuredIds.has(id) ? "missing" : textIds.has(id) ? "configured" : "disabled",
  ]));
}

export function toPracticeDocumentationBlockSummary(block: {
  id: string;
  title: string;
  block_type: string;
  definition?: unknown;
}): PracticeDocumentationBlockSummary {
  if (!BLOCK_TYPES.includes(block.block_type as PracticeDocumentationBlockType)) {
    throw new Error("Ungültige gespeicherte Bausteinart.");
  }
  const definition = block.definition === undefined
    ? { allowedTemplateCategories: ["documentation"] as PracticeDocumentationTemplateCategory[] }
    : parsePracticeDocumentationBlockDefinition(block.definition);
  const outputVariantStatuses = block.definition === undefined
    ? Object.fromEntries(PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS.map(({ id }) => [id, "missing" as const]))
    : getPracticeDocumentationOutputVariantStatuses(parsePracticeDocumentationBlockDefinition(block.definition));
  return {
    id: block.id,
    title: block.title,
    blockType: block.block_type as PracticeDocumentationBlockType,
    allowedTemplateCategories: definition.allowedTemplateCategories,
    outputVariantStatuses,
  };
}

export type PracticeDocumentationOptionInput = {
  value?: string;
  label: string;
  documentationText: string;
  documentationSegments?: PracticeDocumentationSegmentInput[];
};

export type PracticeDocumentationSegmentInput =
  | ConditionalFieldList
  | { kind: "text"; text: string }
  | { kind: "answerRef"; fieldId: string }
  | ({ kind: "selectedOptionList"; fieldId: string; conjunction?: "and" | "or" } & SelectedOptionListOutput)
  | { kind: "conditional"; fieldId: string; optionValue: string; segments: PracticeDocumentationSegmentInput[] };

export type PracticeDocumentationFieldOptionInput = {
  value: string;
  label: string;
};

export type PracticeDocumentationAdditionalFieldInput = {
  id?: string;
  label: string;
  disclosureLabel?: string;
  type: "text" | "textarea" | "date" | "time" | "month" | "number" | "select" | "multi_select" | "yes_no" | "checkbox";
  options?: PracticeDocumentationFieldOptionInput[];
  required?: boolean;
  showForOptionValues?: string[];
  showForFieldId?: string;
  maxLength?: number;
  unit?: string;
  helperText?: string;
  documentationText?: string;
  documentationSegments?: PracticeDocumentationSegmentInput[];
};

export type PracticeDocumentationBlockInput = {
  title: string;
  blockType: PracticeDocumentationBlockType;
  documentationItemType?: "bodyText" | "listItem";
  text?: string;
  helperText?: string;
  unit?: string;
  required?: boolean;
  options?: PracticeDocumentationOptionInput[];
  sharedDocumentationText?: string;
  documentationSegments?: PracticeDocumentationSegmentInput[];
  additionalFields?: PracticeDocumentationAdditionalFieldInput[];
  allowedTemplateCategories?: PracticeDocumentationTemplateCategory[];
  outputVariants?: Record<string, PracticeDocumentationOutputVariantInput>;
};

export type PracticeDocumentationOptionEditorState = Pick<
  PracticeDocumentationBlockInput,
  "options" | "additionalFields" | "documentationSegments" | "outputVariants"
>;

export type PracticeDocumentationAdditionalFieldEditorState = {
  additionalFields: PracticeDocumentationAdditionalFieldInput[];
  outputVariants?: Record<string, PracticeDocumentationOutputVariantInput>;
};

function segmentReferencesOption(
  segments: PracticeDocumentationSegmentInput[] | undefined,
  fieldId: string,
  optionValue: string,
): boolean {
  return segments?.some((segment) => segment.kind === "conditionalFieldList"
    ? segment.entries.some((entry) => (entry.fieldId === fieldId && entry.optionValue === optionValue) ||
      entry.details?.some((detail) => detail.fieldId === fieldId && (detail.optionValue === undefined || detail.optionValue === optionValue)))
    : segment.kind === "selectedOptionList"
    ? segment.fieldId === fieldId
    : segment.kind === "conditional" && (
      (segment.fieldId === fieldId && segment.optionValue === optionValue) ||
      segmentReferencesOption(segment.segments, fieldId, optionValue)
    )) ?? false;
}

function segmentReferencesField(
  segments: PracticeDocumentationSegmentInput[] | undefined,
  fieldId: string,
): boolean {
  return segments?.some((segment) => segment.kind === "conditionalFieldList"
    ? segment.entries.some((entry) => entry.fieldId === fieldId || entry.details?.some((detail) => detail.fieldId === fieldId))
    : segment.kind === "answerRef" || segment.kind === "selectedOptionList"
    ? segment.fieldId === fieldId
    : segment.kind === "conditional" && (
      segment.fieldId === fieldId || segmentReferencesField(segment.segments, fieldId)
    )) ?? false;
}

function hasVariantOutputConfiguration(
  output: PracticeDocumentationVariantOutputTextInput | undefined,
): boolean {
  return Boolean(output && (
    output.outputMode === "none" ||
    output.outputMode === "text" ||
    output.documentationText?.trim() ||
    output.documentationSegments?.length
  ));
}

function remapSegmentField(
  segments: PracticeDocumentationSegmentInput[] | undefined,
  oldFieldId: string,
  newFieldId: string,
): PracticeDocumentationSegmentInput[] | undefined {
  return segments?.map((segment) => segment.kind === "text"
    ? segment
    : segment.kind === "conditionalFieldList"
      ? mapConditionalFieldList(segment, (id) => id === oldFieldId ? newFieldId : id)
    : segment.kind === "answerRef" || segment.kind === "selectedOptionList"
      ? { ...segment, fieldId: segment.fieldId === oldFieldId ? newFieldId : segment.fieldId }
      : {
        ...segment,
        fieldId: segment.fieldId === oldFieldId ? newFieldId : segment.fieldId,
        segments: remapSegmentField(segment.segments, oldFieldId, newFieldId) ?? [],
      });
}

function remapVariantOutputText(
  output: PracticeDocumentationVariantOutputTextInput,
  oldFieldId: string,
  newFieldId: string,
): PracticeDocumentationVariantOutputTextInput {
  return {
    ...output,
    ...(output.documentationSegments
      ? { documentationSegments: remapSegmentField(output.documentationSegments, oldFieldId, newFieldId) }
      : {}),
  };
}

function remapVariantOutputFieldMap(
  outputs: Record<string, PracticeDocumentationVariantOutputTextInput> | undefined,
  oldFieldId: string,
  newFieldId: string,
): Record<string, PracticeDocumentationVariantOutputTextInput> | undefined {
  if (!outputs) return undefined;
  return Object.fromEntries(Object.entries(outputs).map(([fieldId, output]) => [
    fieldId === oldFieldId ? newFieldId : fieldId,
    remapVariantOutputText(output, oldFieldId, newFieldId),
  ]));
}

function remapVariantOutputOptionMap(
  outputs: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> | undefined,
  oldFieldId: string,
  newFieldId: string,
): Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> | undefined {
  if (!outputs) return undefined;
  return Object.fromEntries(Object.entries(outputs).map(([fieldId, options]) => [
    fieldId === oldFieldId ? newFieldId : fieldId,
    Object.fromEntries(Object.entries(options).map(([value, output]) => [
      value,
      remapVariantOutputText(output, oldFieldId, newFieldId),
    ])),
  ]));
}

export function renamePracticeDocumentationAdditionalField(
  state: PracticeDocumentationAdditionalFieldEditorState,
  oldFieldId: string,
  newFieldId: string,
): { ok: true; value: PracticeDocumentationAdditionalFieldEditorState } | { ok: false; error: string } {
  if (!ID_PATTERN.test(newFieldId)) return { ok: false, error: "Die neue Zusatzfeld-ID ist ungültig." };
  if (!(state.additionalFields ?? []).some((field) => field.id === oldFieldId)) {
    return { ok: false, error: "Die Zusatzangabe konnte nicht gefunden werden." };
  }
  if ((state.additionalFields ?? []).some((field) => field.id === newFieldId)) {
    return { ok: false, error: "Die neue Zusatzfeld-ID ist bereits vergeben." };
  }

  const outputVariants = Object.fromEntries(Object.entries(state.outputVariants ?? {}).map(([variantId, variant]) => [
    variantId,
    {
      ...variant,
      ...(variant.documentationSegments
        ? { documentationSegments: remapSegmentField(variant.documentationSegments, oldFieldId, newFieldId) }
        : {}),
      ...(variant.fieldTexts
        ? { fieldTexts: remapVariantOutputFieldMap(variant.fieldTexts, oldFieldId, newFieldId) }
        : {}),
      ...(variant.optionTexts
        ? { optionTexts: remapVariantOutputOptionMap(variant.optionTexts, oldFieldId, newFieldId) }
        : {}),
      ...(variant.repeatableGroups ? {
        repeatableGroups: Object.fromEntries(Object.entries(variant.repeatableGroups).map(([groupId, group]) => [
          groupId,
          {
            ...group,
            ...(group.groupByFieldKeys ? { groupByFieldKeys: group.groupByFieldKeys.map((key) => key === oldFieldId ? newFieldId : key) } : {}),
            ...(group.fieldTexts
              ? { fieldTexts: remapVariantOutputFieldMap(group.fieldTexts, oldFieldId, newFieldId) }
              : {}),
            ...(group.optionTexts
              ? { optionTexts: remapVariantOutputOptionMap(group.optionTexts, oldFieldId, newFieldId) }
              : {}),
          },
        ])),
      } : {}),
    },
  ]));
  return {
    ok: true,
    value: {
      additionalFields: (state.additionalFields ?? []).map((field) => ({
        ...field,
        ...(field.id === oldFieldId ? { id: newFieldId } : {}),
        ...(field.showForFieldId === oldFieldId ? { showForFieldId: newFieldId } : {}),
        ...(field.documentationSegments
          ? { documentationSegments: remapSegmentField(field.documentationSegments, oldFieldId, newFieldId) }
          : {}),
      })),
      ...(state.outputVariants ? { outputVariants } : {}),
    },
  };
}

export function removePracticeDocumentationAdditionalField(
  state: PracticeDocumentationAdditionalFieldEditorState,
  fieldId: string,
): { ok: true; value: PracticeDocumentationAdditionalFieldEditorState } | { ok: false; error: string } {
  const field = (state.additionalFields ?? []).find((candidate) => candidate.id === fieldId);
  if (!field) return { ok: false, error: "Die Zusatzangabe konnte nicht gefunden werden." };
  const dependentField = (state.additionalFields ?? []).find((candidate) => candidate.id !== fieldId && (
    candidate.showForFieldId === fieldId ||
    segmentReferencesField(candidate.documentationSegments, fieldId)
  ));
  const dependentOutput = Object.values(state.outputVariants ?? {}).some((variant) => {
    if (segmentReferencesField(variant.documentationSegments, fieldId) ||
      hasVariantOutputConfiguration(variant.fieldTexts?.[fieldId]) ||
      Object.values(variant.optionTexts?.[fieldId] ?? {}).some((output) => hasVariantOutputConfiguration(output)) ||
      Object.values(variant.fieldTexts ?? {}).some((output) => segmentReferencesField(output.documentationSegments, fieldId)) ||
      Object.values(variant.optionTexts ?? {}).some((options) =>
        Object.values(options).some((output) => segmentReferencesField(output.documentationSegments, fieldId)))) {
      return true;
    }
    return Object.values(variant.repeatableGroups ?? {}).some((group) =>
      group.groupByFieldKeys?.includes(fieldId) ||
      hasVariantOutputConfiguration(group.fieldTexts?.[fieldId]) ||
      Object.values(group.optionTexts?.[fieldId] ?? {}).some((output) => hasVariantOutputConfiguration(output)) ||
      Object.values(group.fieldTexts ?? {}).some((output) => segmentReferencesField(output.documentationSegments, fieldId)) ||
      Object.values(group.optionTexts ?? {}).some((options) =>
        Object.values(options).some((output) => segmentReferencesField(output.documentationSegments, fieldId))));
  });
  if (dependentField || dependentOutput) {
    const dependency = dependentField
      ? `Zusatzangabe „${dependentField.label}“`
      : "eine Ausgabevariante";
    return { ok: false, error: `Die Zusatzangabe „${field.label}“ kann nicht entfernt werden, weil ${dependency} darauf verweist. Entfernen Sie zuerst die abhängigen Verweise.` };
  }
  return {
    ok: true,
    value: {
      ...state,
      additionalFields: (state.additionalFields ?? []).filter((candidate) => candidate.id !== fieldId),
    },
  };
}

export function removePracticeDocumentationOption(
  state: PracticeDocumentationOptionEditorState,
  sourceFieldId: string,
  optionValue: string,
): { ok: true; value: PracticeDocumentationOptionEditorState } | { ok: false; error: string } {
  const sourceField = sourceFieldId === "__primary"
    ? undefined
    : state.additionalFields?.find((field) => field.id === sourceFieldId);
  const sourceOptions = sourceFieldId === "__primary"
    ? state.options ?? []
    : sourceField?.options ?? [];
  const optionIndex = sourceOptions.findIndex((option) => (option.value ?? option.label) === optionValue);
  if (optionIndex < 0) return { ok: false, error: "Die Auswahloption konnte nicht gefunden werden." };
  if (sourceOptions.length <= 1) return { ok: false, error: "Eine Auswahl benötigt mindestens eine Option." };

  const dependentField = state.additionalFields?.find((field) => (
    (field.showForFieldId ?? "__primary") === sourceFieldId &&
    (field.showForOptionValues ?? []).includes(optionValue)
  ));
  const survivingOptionSegments = sourceFieldId === "__primary"
    ? (state.options ?? []).filter((_, index) => index !== optionIndex).some((option) => segmentReferencesOption(option.documentationSegments, sourceFieldId, optionValue))
    : false;
  const dependentSegment = survivingOptionSegments ||
    segmentReferencesOption(state.documentationSegments, sourceFieldId, optionValue) ||
    (state.additionalFields ?? []).some((field) => segmentReferencesOption(field.documentationSegments, sourceFieldId, optionValue)) ||
    Object.values(state.outputVariants ?? {}).some((variant) => Object.values(variant.repeatableGroups ?? {}).some((group) =>
      group.optionTexts?.[sourceFieldId]?.[optionValue] !== undefined ||
      Object.values(group.fieldTexts ?? {}).some((output) =>
        segmentReferencesOption(output.documentationSegments, sourceFieldId, optionValue)) ||
      Object.values(group.optionTexts ?? {}).some((options) =>
        Object.values(options).some((output) =>
          segmentReferencesOption(output.documentationSegments, sourceFieldId, optionValue)))));
  if (dependentField || dependentSegment) {
    const dependency = dependentField
      ? `Zusatzangabe „${dependentField.label}“`
      : "eine bedingte Ausgaberegel";
    return { ok: false, error: `Die Option „${optionValue}“ kann nicht entfernt werden, weil ${dependency} davon abhängt.` };
  }

  if (sourceFieldId === "__primary") {
    return { ok: true, value: { ...state, options: (state.options ?? []).filter((_, index) => index !== optionIndex) } };
  }
  return {
    ok: true,
    value: {
      ...state,
      additionalFields: (state.additionalFields ?? []).map((field) => field.id === sourceFieldId
        ? { ...field, options: (field.options ?? []).filter((_, index) => index !== optionIndex) }
        : field),
    },
  };
}

type ValidationResult =
  | { ok: true; value: PracticeDocumentationBlockInput }
  | { ok: false; error: string };

const BLOCK_TYPES: readonly PracticeDocumentationBlockType[] = [
  "text", "paragraph", "selection", "measurement", "list", "hint",
  "repeatable", "month",
];
const DIRECT_SEGMENT_BLOCK_TYPES: readonly PracticeDocumentationBlockType[] = [
  "text", "measurement", "month",
];
const ID_PATTERN = /^[A-Za-z0-9_-]{1,160}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== "string") throw new Error(`${label} ist erforderlich.`);
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} darf nicht leer sein.`);
  if (normalized.length > maxLength) throw new Error(`${label} überschreitet die maximale Länge von ${maxLength} Zeichen.`);
  if (/[\u0000-\u001F\u007F]/.test(normalized)) throw new Error(`${label} enthält unzulässige Steuerzeichen.`);
  return normalized;
}

function normalizeOptionalText(
  value: unknown,
  label: string,
  maxLength: number,
  allowLineBreaks = false,
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`${label} muss Text sein.`);
  const normalized = allowLineBreaks ? value.replace(/\r\n?/g, "\n").trim() : value.trim();
  if (!normalized) return undefined;
  if (allowLineBreaks) {
    if (normalized.length > maxLength) throw new Error(`${label} überschreitet die maximale Länge von ${maxLength} Zeichen.`);
    if (/[\u0000-\u0009\u000B-\u001F\u007F]/.test(normalized)) {
      throw new Error(`${label} enthält unzulässige Steuerzeichen.`);
    }
    return normalized;
  }
  return normalizeText(normalized, label, maxLength);
}

function normalizeDocumentContent(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} ist erforderlich.`);
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} darf nicht leer sein.`);
  if (/[\u0000-\u0008\u000B\u000C-\u001F\u007F]/.test(normalized)) throw new Error(`${label} enthält unzulässige Steuerzeichen.`);
  return normalized;
}

const OUTPUT_VARIANT_LABELS: Record<string, string> = {
  facharztbrief: "Facharztbrief",
  patientenbrief: "Patientenbrief",
  krankenblatt: "Krankenblatt",
};

function variantOutputContext(blockTitle: string, variantId: string, subject: string): string {
  return `Baustein „${blockTitle}“, Ausgabevariante „${OUTPUT_VARIANT_LABELS[variantId] ?? variantId}“, ${subject}`;
}

function normalizeVariantOutputText(
  raw: unknown,
  context: string,
): PracticeDocumentationVariantOutputTextInput {
  if (!isRecord(raw)) throw new Error(`${context}: Ausgabekonfiguration ist ungültig.`);
  if (raw.outputMode !== undefined && raw.outputMode !== "text" && raw.outputMode !== "none") {
    throw new Error(`${context}: unbekannter Ausgabestatus.`);
  }
  const documentationText = raw.documentationText === undefined
    ? undefined
    : typeof raw.documentationText === "string" && raw.documentationText.trim() === ""
      ? ""
      : normalizeDocumentContent(raw.documentationText, `${context}, Textfeld`);
  if (documentationText && documentationText.length > PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH) {
    throw new Error(`${context}, Textfeld überschreitet die maximale Länge von ${PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH} Zeichen.`);
  }
  const documentationSegments = normalizeSegments(raw.documentationSegments, context);
  const hasContent = Boolean(documentationText?.trim()) || Boolean(documentationSegments?.length);
  if (raw.outputMode === "none" && hasContent) {
    throw new Error(`${context}: Status „keine Ausgabe“ ist mit Text oder Segmenten nicht vereinbar.`);
  }
  if (raw.outputMode === "text" && !hasContent) {
    throw new Error(`${context}: Status „Text vorhanden“ benötigt Text oder mindestens ein Segment.`);
  }
  return {
    ...(raw.outputMode ? { outputMode: raw.outputMode } : {}),
    ...(documentationText !== undefined ? { documentationText } : {}),
    ...(documentationSegments ? { documentationSegments } : {}),
  };
}

function normalizeOutputVariants(
  raw: unknown,
  blockTitle: string,
  additionalFields: PracticeDocumentationAdditionalFieldInput[],
  primaryOptions: PracticeDocumentationOptionInput[],
): Record<string, PracticeDocumentationOutputVariantInput> | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw) || Object.keys(raw).length > 20) {
    throw new Error("Ungültige Dokumentausgabevarianten.");
  }
  const fieldLabel = (fieldId: string) => fieldId === "__primary"
    ? "primäre Frage"
    : additionalFields.find((field) => field.id === fieldId)?.label ?? `Feld ${fieldId}`;
  const optionLabel = (fieldId: string, optionValue: string) => (fieldId === "__primary"
    ? primaryOptions
    : additionalFields.find((field) => field.id === fieldId)?.options ?? [])
    .find((option) => (option.value ?? option.label) === optionValue)?.label ?? optionValue;
  const variants: Record<string, PracticeDocumentationOutputVariantInput> = {};
  for (const [variantId, rawVariant] of Object.entries(raw)) {
    const rootContext = variantOutputContext(blockTitle, variantId, "Ausgabe des Bausteins");
    if (!ID_PATTERN.test(variantId) || !isRecord(rawVariant)) {
      throw new Error(`${rootContext}: Variantenkonfiguration ist ungültig.`);
    }
    const rootOutput = normalizeVariantOutputText(rawVariant, rootContext);
    if (rawVariant.outputFormat !== undefined &&
      rawVariant.outputFormat !== "lines" && rawVariant.outputFormat !== "prose") {
      throw new Error(`${rootContext}: unbekanntes Ausgabeformat.`);
    }
    const introductionText = normalizeOptionalText(
      rawVariant.introductionText,
      variantOutputContext(blockTitle, variantId, "Einleitungstext"),
      PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH,
      true,
    );
    const sharedDocumentationText = rawVariant.sharedDocumentationText === undefined
      ? undefined
      : typeof rawVariant.sharedDocumentationText === "string" && rawVariant.sharedDocumentationText.trim() === ""
        ? ""
        : normalizeDocumentContent(rawVariant.sharedDocumentationText, variantOutputContext(blockTitle, variantId, "gemeinsamer Ausgabetext"));
    if (sharedDocumentationText && sharedDocumentationText.length > PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH) {
      throw new Error(`${variantOutputContext(blockTitle, variantId, "gemeinsamer Ausgabetext")} überschreitet die maximale Länge von ${PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH} Zeichen.`);
    }

    let fieldTexts: PracticeDocumentationOutputVariantInput["fieldTexts"];
    if (rawVariant.fieldTexts !== undefined) {
      if (!isRecord(rawVariant.fieldTexts)) throw new Error("Ungültige Feld-Ausgabevariante.");
      fieldTexts = Object.fromEntries(Object.entries(rawVariant.fieldTexts).map(([fieldId, output]) => {
        if (fieldId !== "__primary" && !ID_PATTERN.test(fieldId)) throw new Error("Ungültige Feldreferenz in Ausgabevariante.");
        return [fieldId, normalizeVariantOutputText(output, variantOutputContext(
          blockTitle,
          variantId,
          fieldId === "__primary" ? "Ausgabe der primären Frage" : `Ausgabe für Zusatzangabe „${fieldLabel(fieldId)}“`,
        ))];
      }));
    }

    let optionTexts: PracticeDocumentationOutputVariantInput["optionTexts"];
    if (rawVariant.optionTexts !== undefined) {
      if (!isRecord(rawVariant.optionTexts)) throw new Error("Ungültige Options-Ausgabevariante.");
      optionTexts = Object.fromEntries(Object.entries(rawVariant.optionTexts).map(([fieldId, rawOptions]) => {
        if ((fieldId !== "__primary" && !ID_PATTERN.test(fieldId)) || !isRecord(rawOptions)) {
          throw new Error("Ungültige Optionsreferenz in Ausgabevariante.");
        }
        return [fieldId, Object.fromEntries(Object.entries(rawOptions).map(([optionValue, output]) => {
          if (!optionValue || optionValue.length > 160) throw new Error("Ungültiger Optionswert in Ausgabevariante.");
          return [optionValue, normalizeVariantOutputText(output, variantOutputContext(
            blockTitle,
            variantId,
            `Ausgabe für ${fieldLabel(fieldId)}, Option „${optionLabel(fieldId, optionValue)}“`,
          ))];
        }))];
      }));
    }

    let repeatableGroups: PracticeDocumentationOutputVariantInput["repeatableGroups"];
    if (rawVariant.repeatableGroups !== undefined) {
      if (!isRecord(rawVariant.repeatableGroups)) throw new Error("Ungültige Wiederholungs-Ausgabevariante.");
      repeatableGroups = Object.fromEntries(Object.entries(rawVariant.repeatableGroups).map(([groupId, rawGroup]) => {
        if ((groupId !== "__primary" && !ID_PATTERN.test(groupId)) || !isRecord(rawGroup)) {
          throw new Error("Ungültige Wiederholungsgruppenreferenz.");
        }
        const itemType = rawGroup.itemType;
        if (itemType !== undefined &&
          itemType !== "bodyText" &&
          itemType !== "freeText" &&
          itemType !== "measurement" &&
          itemType !== "status" &&
          itemType !== "listItem") {
          throw new Error("Ungültiger Ausgabetyp für Wiederholungsgruppe.");
        }
        if (rawGroup.inheritInstanceTexts !== undefined && typeof rawGroup.inheritInstanceTexts !== "boolean") {
          throw new Error("Ungültige Standardausgabe für Wiederholungsgruppe.");
        }
        const groupByFieldKeys = rawGroup.groupByFieldKeys;
        if (groupByFieldKeys !== undefined && (!Array.isArray(groupByFieldKeys) ||
          groupByFieldKeys.some((key) => typeof key !== "string" || !ID_PATTERN.test(key)) ||
          new Set(groupByFieldKeys).size !== groupByFieldKeys.length)) {
          throw new Error("Ungültige Gruppierungsfelder für die Wiederholungsausgabe.");
        }
        let groupFieldTexts: PracticeDocumentationRepeatableVariantInput["fieldTexts"];
        if (rawGroup.fieldTexts !== undefined) {
          if (!isRecord(rawGroup.fieldTexts)) throw new Error("Ungültige Wiederholungsfeld-Ausgabe.");
          groupFieldTexts = Object.fromEntries(Object.entries(rawGroup.fieldTexts).map(([fieldId, output]) => {
            if (!ID_PATTERN.test(fieldId)) throw new Error("Ungültige Wiederholungsfeldreferenz.");
            return [fieldId, normalizeVariantOutputText(output, variantOutputContext(
              blockTitle,
              variantId,
              `Ausgabe für Wiederholungsfeld „${fieldLabel(fieldId)}“`,
            ))];
          }));
        }
        let groupOptionTexts: PracticeDocumentationRepeatableVariantInput["optionTexts"];
        if (rawGroup.optionTexts !== undefined) {
          if (!isRecord(rawGroup.optionTexts)) throw new Error("Ungültige Wiederholungsoptions-Ausgabe.");
          groupOptionTexts = Object.fromEntries(Object.entries(rawGroup.optionTexts).map(([fieldId, rawOptions]) => {
            if (!ID_PATTERN.test(fieldId) || !isRecord(rawOptions)) {
              throw new Error("Ungültige Wiederholungsoptionsreferenz.");
            }
            return [fieldId, Object.fromEntries(Object.entries(rawOptions).map(([optionValue, output]) => {
              if (!optionValue || optionValue.length > 160) throw new Error("Ungültiger Wiederholungsoptionswert.");
              return [optionValue, normalizeVariantOutputText(output, variantOutputContext(
                blockTitle,
                variantId,
                `Ausgabe für Wiederholungsfeld „${fieldLabel(fieldId)}“, Option „${optionLabel(fieldId, optionValue)}“`,
              ))];
            }))];
          }));
        }
        return [groupId, {
          ...(itemType ? { itemType } : {}),
          ...(rawGroup.inheritInstanceTexts === true ? { inheritInstanceTexts: true } : {}),
          ...(groupByFieldKeys?.length ? { groupByFieldKeys } : {}),
          ...(groupFieldTexts ? { fieldTexts: groupFieldTexts } : {}),
          ...(groupOptionTexts ? { optionTexts: groupOptionTexts } : {}),
        }];
      }));
    }

    variants[variantId] = {
      ...rootOutput,
      ...(rawVariant.outputFormat ? { outputFormat: rawVariant.outputFormat } : {}),
      ...(introductionText ? { introductionText } : {}),
      ...(sharedDocumentationText !== undefined ? { sharedDocumentationText } : {}),
      ...(fieldTexts ? { fieldTexts } : {}),
      ...(optionTexts ? { optionTexts } : {}),
      ...(repeatableGroups ? { repeatableGroups } : {}),
    };
  }
  return variants;
}

function normalizeOptions(raw: unknown, blockTitle: string): PracticeDocumentationOptionInput[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) {
    throw new Error("Auswahl und Aufzählung benötigen mindestens eine Option.");
  }
  const values = new Set<string>();
  return raw.map((item, index) => {
    if (!isRecord(item)) throw new Error("Ungültige Option.");
    const optionLabel = typeof item.label === "string" && item.label.trim() ? item.label.trim() : `Option ${index + 1}`;
    const outputContext = `Baustein „${blockTitle}“, Standardausgabe für Option „${optionLabel}“`;
    const value = item.value === undefined || item.value === ""
      ? undefined
      : normalizeText(item.value, "Options-ID", 160);
    if (value && (!ID_PATTERN.test(value) || values.has(value))) {
      throw new Error("Options-ID ist ungültig oder doppelt vorhanden.");
    }
    if (value) values.add(value);
    const documentationSegments = normalizeSegments(item.documentationSegments, outputContext);
    const documentationText = typeof item.documentationText === "string" && item.documentationText.trim()
      ? normalizeText(item.documentationText, outputContext, PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH)
      : undefined;
    if (!documentationText && !documentationSegments) {
      throw new Error(`${outputContext}: Text oder mindestens ein gültiges Segment ist erforderlich.`);
    }
    return {
      ...(value ? { value } : {}),
      label: normalizeText(item.label, "Optionsbezeichnung", 240),
      documentationText: documentationText ?? "",
      ...(documentationSegments ? { documentationSegments } : {}),
    };
  });
}

function normalizeSegments(raw: unknown, context = "Ausgabetext"): PracticeDocumentationSegmentInput[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) {
    throw new Error(`${context}: Segmentliste muss 1 bis 50 Segmente enthalten.`);
  }
  return raw.map((item, index) => {
    const segmentContext = `${context}, Segment ${index + 1}`;
    if (!isRecord(item) || (item.kind !== "text" && item.kind !== "answerRef" && item.kind !== "selectedOptionList" && item.kind !== "conditional" && item.kind !== "conditionalFieldList")) {
      throw new Error(`${segmentContext}: unbekannter Segmenttyp.`);
    }
    if (item.kind === "conditionalFieldList") {
      const affixes = (part: Record<string, unknown>) => {
        for (const key of ["prefix", "suffix"] as const) {
          const value = part[key];
          if (value !== undefined && (typeof value !== "string" || value.length > 500 || /[\u0000-\u001F\u007F]/.test(value))) {
            throw new Error(`${segmentContext}: ungültiger Zusatztext.`);
          }
        }
        return { ...(typeof part.prefix === "string" && part.prefix ? { prefix: part.prefix } : {}),
          ...(typeof part.suffix === "string" && part.suffix ? { suffix: part.suffix } : {}) };
      };
      if (!Array.isArray(item.entries) || !item.entries.length || item.entries.length > 32 ||
        (item.conjunction !== undefined && item.conjunction !== "and" && item.conjunction !== "or") ||
        (item.asParagraph !== undefined && typeof item.asParagraph !== "boolean")) {
        throw new Error(`${segmentContext}: bedingte Aufzählung benötigt 1 bis 32 gültige Einträge.`);
      }
      return { kind: "conditionalFieldList", ...affixes(item), ...(item.conjunction ? { conjunction: item.conjunction } : {}),
        ...(item.asParagraph ? { asParagraph: true } : {}),
        ...(normalizeOptionalText(item.emptyFallback, `${segmentContext}: Ersatztext bei leerer Aufzählung`, PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH)
          ? { emptyFallback: normalizeOptionalText(item.emptyFallback, `${segmentContext}: Ersatztext bei leerer Aufzählung`, PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH) }
          : {}),
        entries: item.entries.map((entry, entryIndex) => {
          const entryContext = `${segmentContext}, Eintrag ${entryIndex + 1}`;
          if (!isRecord(entry) || (entry.details !== undefined && (!Array.isArray(entry.details) || entry.details.length > 12))) {
            throw new Error(`${entryContext}: ungültiger Eintrag oder zu viele Zusätze.`);
          }
          if (entry.fallback !== undefined && typeof entry.fallback !== "boolean") throw new Error(`${entryContext}: ungültige Ersatzregel.`);
          if (entry.detailsMode !== undefined && entry.detailsMode !== "append" && entry.detailsMode !== "replace") {
            throw new Error(`${entryContext}: ungültiger Umgang mit Zusatzangaben.`);
          }
          return {
            fieldId: normalizeText(entry.fieldId, `${entryContext}: Frage`, 160),
            optionValue: normalizeText(entry.optionValue, `${entryContext}: Antwortwert`, 240),
            text: normalizeText(entry.text, `${entryContext}: Textfragment`, 500),
            ...(entry.fallback ? { fallback: true } : {}),
            ...(entry.detailsMode ? { detailsMode: entry.detailsMode } : {}),
            ...(Array.isArray(entry.details) && entry.details.length ? { details: entry.details.map((detail) => {
              if (!isRecord(detail)) throw new Error(`${entryContext}: ungültiger Zusatz.`);
              return { fieldId: normalizeText(detail.fieldId, `${entryContext}: Zusatzfeld`, 160), ...affixes(detail),
                ...(detail.optionValue !== undefined ? {
                  optionValue: normalizeText(detail.optionValue, `${entryContext}: Antwortwert für Zusatz`, 240),
                  text: normalizeText(detail.text, `${entryContext}: Zusatzfragment`, 500),
                } : {}) };
            }) } : {}),
          };
        }),
      };
    }
    if (item.kind === "text") {
      if (typeof item.text !== "string") throw new Error(`${segmentContext}: Festtext muss eine Zeichenkette sein.`);
      if (!item.text.trim()) throw new Error(`${segmentContext}: Festtext darf nicht leer sein.`);
      if (item.text.length > PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH) {
        throw new Error(`${segmentContext}: Festtext überschreitet die maximale Länge von ${PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH} Zeichen.`);
      }
      if (/[\u0000-\u001F\u007F]/.test(item.text)) throw new Error(`${segmentContext}: Festtext enthält unzulässige Steuerzeichen.`);
      return { kind: "text", text: item.text };
    }
    if (item.kind === "conditional") {
      return {
        kind: "conditional",
        fieldId: normalizeText(item.fieldId, `${segmentContext}: Bedingungsfrage`, 160),
        optionValue: normalizeText(item.optionValue, `${segmentContext}: Bedingungswert`, 240),
        segments: normalizeSegments(item.segments, `${segmentContext}, Bedingung`) ?? [],
      };
    }
    if (item.kind === "selectedOptionList") {
      if (item.conjunction !== undefined && item.conjunction !== "and" && item.conjunction !== "or") {
        throw new Error(`${segmentContext}: ungültige Verknüpfung für Mehrfachauswahl.`);
      }
      const listAffix = (key: "prefix" | "suffix") => {
        const affix = item[key];
        if (affix === undefined) return undefined;
        if (typeof affix !== "string" || affix.length > 500 || /[\u0000-\u001F\u007F]/.test(affix)) {
          throw new Error(`${segmentContext}: ungültiger Text vor oder nach der Aufzählung.`);
        }
        return affix || undefined;
      };
      const prefix = listAffix("prefix");
      const suffix = listAffix("suffix");
      const emptyFallback = normalizeOptionalText(item.emptyFallback, `${segmentContext}: Ersatztext bei leerer Aufzählung`, PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH);
      return {
        kind: "selectedOptionList",
        fieldId: normalizeText(item.fieldId, `${segmentContext}: Mehrfachauswahlfeld`, 160),
        ...(item.conjunction ? { conjunction: item.conjunction } : {}),
        ...(prefix ? { prefix } : {}),
        ...(suffix ? { suffix } : {}),
        ...(emptyFallback ? { emptyFallback } : {}),
      };
    }
    return { kind: "answerRef", fieldId: normalizeText(item.fieldId, `${segmentContext}: Antwortreferenz`, 160) };
  });
}

function normalizeAdditionalFields(raw: unknown, requireCondition: boolean, blockTitle: string, maxFields: number): PracticeDocumentationAdditionalFieldInput[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > maxFields) throw new Error("Zu viele Zusatzangaben.");
  const ids = new Set<string>();
  return raw.map((item) => {
    if (!isRecord(item)) throw new Error("Ungültige Zusatzangabe.");
    const fieldLabel = typeof item.label === "string" && item.label.trim() ? item.label.trim() : "Unbenannte Zusatzangabe";
    const outputContext = `Baustein „${blockTitle}“, Standardausgabe für Zusatzangabe „${fieldLabel}“`;
    const id = item.id === undefined ? undefined : normalizeText(item.id, "Zusatzfeld-ID", 160);
    if (id && (!ID_PATTERN.test(id) || ids.has(id))) throw new Error("Zusatzfeld-ID ist ungültig oder doppelt vorhanden.");
    if (id) ids.add(id);
    const type = item.type;
    if (type !== "text" && type !== "textarea" && type !== "date" && type !== "time" && type !== "month" && type !== "number" && type !== "select" && type !== "multi_select" && type !== "yes_no" && type !== "checkbox") {
      throw new Error("Ungültiger Typ für Zusatzangabe.");
    }
    const options = type === "select" || type === "multi_select" ? normalizeFieldOptions(item.options) : undefined;
    const helperText = normalizeOptionalText(item.helperText, `Eingabehinweis für „${fieldLabel}“`, PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH);
    const disclosureLabel = normalizeOptionalText(item.disclosureLabel, "Aufklappbarer Bereich", 120);
    if (requireCondition && (!Array.isArray(item.showForOptionValues) || item.showForOptionValues.length === 0)) {
      throw new Error("Jede Zusatzangabe benötigt mindestens eine Auswahloption.");
    }
    const showForOptionValues = Array.isArray(item.showForOptionValues)
      ? item.showForOptionValues.map((value) => normalizeText(value, "Auswahlzuordnung", 160))
      : [];
    return {
      ...(id ? { id } : {}),
      label: normalizeText(item.label, "Feldbezeichnung", 240),
      type,
      ...(options ? { options } : {}),
      required: item.required === true,
      showForOptionValues,
      ...(item.showForFieldId !== undefined ? { showForFieldId: normalizeText(item.showForFieldId, "Bedingungsfrage", 160) } : {}),
      ...(typeof item.maxLength === "number" ? { maxLength: Math.max(1, Math.min(2000, Math.floor(item.maxLength))) } : {}),
      ...(typeof item.unit === "string" && item.unit.trim() ? { unit: normalizeText(item.unit, "Einheit", 40) } : {}),
      ...(helperText ? { helperText } : {}),
      ...(disclosureLabel ? { disclosureLabel } : {}),
      ...(typeof item.documentationText === "string" && item.documentationText.trim() ? { documentationText: normalizeText(item.documentationText, outputContext, PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH) } : {}),
      ...(item.documentationSegments ? { documentationSegments: normalizeSegments(item.documentationSegments, outputContext) } : {}),
    };
  });
}

function normalizeFieldOptions(raw: unknown): PracticeDocumentationFieldOptionInput[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) {
    throw new Error("Eine Auswahl-Zusatzangabe benötigt mindestens eine Option.");
  }
  const values = new Set<string>();
  return raw.map((item) => {
    if (!isRecord(item)) throw new Error("Ungültige Auswahloption.");
    const value = normalizeText(item.value, "Auswahlwert", 160);
    if (values.has(value)) throw new Error("Auswahlwert ist doppelt vorhanden.");
    values.add(value);
    return { value, label: normalizeText(item.label, "Auswahllabel", 240) };
  });
}

export function validatePracticeDocumentationBlock(input: unknown, maxAdditionalFields?: number): ValidationResult {
  if (!isRecord(input)) return { ok: false, error: "Ungültiger Dokumentationsbaustein." };
  try {
    const blockType = input.blockType;
    if (typeof blockType !== "string" || !BLOCK_TYPES.includes(blockType as PracticeDocumentationBlockType)) {
      throw new Error("Bitte eine gültige Bausteinart auswählen.");
    }
    const normalizedType = blockType as PracticeDocumentationBlockType;
    const value: PracticeDocumentationBlockInput = {
      title: normalizeText(input.title, "Titel", PRACTICE_DOCUMENTATION_BLOCK_TITLE_MAX_LENGTH),
      blockType: normalizedType,
      required: input.required === true,
      allowedTemplateCategories: normalizeAllowedTemplateCategories(input.allowedTemplateCategories),
    };
    if (normalizedType === "paragraph") {
      value.text = normalizeDocumentContent(input.text, "Inhalt");
    } else if (normalizedType === "text" || normalizedType === "hint") {
      value.text = normalizeText(
        input.text ?? input.title,
        "Eingabeaufforderung",
        PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH,
      );
    }
    const helperText = normalizeOptionalText(input.helperText, "Eingabehinweis", PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH);
    if (helperText) value.helperText = helperText;
    if (normalizedType === "measurement" && input.unit !== undefined && input.unit !== "") {
      value.unit = normalizeText(input.unit, "Einheit", 40);
    }
    if (DIRECT_SEGMENT_BLOCK_TYPES.includes(normalizedType) && input.documentationSegments !== undefined) {
      value.documentationSegments = normalizeSegments(input.documentationSegments);
    }
    if (normalizedType === "selection" || normalizedType === "list") {
      value.options = normalizeOptions(input.options, value.title);
      if (input.documentationItemType !== undefined) {
        if (input.documentationItemType !== "bodyText" && input.documentationItemType !== "listItem") {
          throw new Error("Bitte eine gültige Darstellung der Auswahloptionen wählen.");
        }
        value.documentationItemType = input.documentationItemType;
      }
      if (typeof input.sharedDocumentationText === "string" && input.sharedDocumentationText.trim()) {
        value.sharedDocumentationText = normalizeText(input.sharedDocumentationText, "Gemeinsamer Ausgabetext", PRACTICE_DOCUMENTATION_BLOCK_TEXT_MAX_LENGTH);
      }
    }
    value.additionalFields = normalizeAdditionalFields(
      input.additionalFields,
      normalizedType !== "repeatable" && !DIRECT_SEGMENT_BLOCK_TYPES.includes(normalizedType),
      value.title,
      maxAdditionalFields ?? (normalizedType === "repeatable" ? 32 : 20),
    );
    value.outputVariants = normalizeOutputVariants(input.outputVariants, value.title, value.additionalFields, value.options ?? []);
    const additionalFields = value.additionalFields;
    const optionValues = new Set((value.options ?? []).map((option) => option.value ?? option.label));
    const fieldIds = new Set(additionalFields.map((field) => field.id).filter((id): id is string => Boolean(id)));
    const questionIds = new Set(["__primary", ...fieldIds]);
    const fieldIndex = new Map(additionalFields.flatMap((field, index) => field.id ? [[field.id, index] as const] : []));
    const optionValuesFor = (questionId: string) => {
      if (questionId === "__primary") return optionValues;
      const field = additionalFields.find((candidate) => candidate.id === questionId);
      return new Set(field?.options?.map((option) => option.value) ?? []);
    };
    const validateList = (segment: ConditionalFieldList, hasField: (id: string) => boolean, optionsFor: (id: string) => Set<string>) => {
      const pairs = new Set<string>();
      for (const entry of segment.entries) {
        const key = JSON.stringify([entry.fieldId, entry.optionValue]);
        if (!optionsFor(entry.fieldId).has(entry.optionValue) || pairs.has(key)) {
          throw new Error("Die bedingte Aufzählung enthält einen unbekannten oder doppelten Antwortwert.");
        }
        pairs.add(key);
        for (const detail of entry.details ?? []) {
          if (!hasField(detail.fieldId) || (detail.optionValue !== undefined && !optionsFor(detail.fieldId).has(detail.optionValue))) {
            throw new Error("Die bedingte Aufzählung verweist auf ein unbekanntes Zusatzfeld oder einen unbekannten Zusatzwert.");
          }
        }
      }
    };
    const assertPreviousQuestion = (questionId: string, currentIndex: number) => {
      if (!questionIds.has(questionId)) throw new Error("Eine Zusatzangabe verweist auf eine unbekannte Bedingungsfrage.");
      if (questionId !== "__primary" && (fieldIndex.get(questionId) ?? Number.MAX_SAFE_INTEGER) >= currentIndex) {
        throw new Error("Eine Zusatzangabe darf nur von einer vorherigen Frage abhängen.");
      }
    };
    for (const [index, field] of additionalFields.entries()) {
      if (normalizedType === "repeatable") continue;
      const sourceId = field.showForFieldId ?? "__primary";
      assertPreviousQuestion(sourceId, index);
      const sourceValues = optionValuesFor(sourceId);
      if ((field.showForOptionValues ?? []).some((optionValue) => !sourceValues.has(optionValue))) {
        throw new Error("Eine Zusatzangabe verweist auf einen unbekannten Auswahlwert.");
      }
    }
    if (normalizedType === "repeatable") {
      const repeatableFieldIds = new Set(additionalFields.map((field) => field.id).filter((id): id is string => Boolean(id)));
      const repeatableFieldById = new Map(additionalFields.flatMap((field) => field.id ? [[field.id, field] as const] : []));
      const repeatableOptions = new Map(additionalFields.map((field) => [field.id, new Set(
        field.type === "yes_no"
          ? ["ja", "nein"]
          : field.type === "checkbox"
            ? ["ja"]
            : (field.options ?? []).map((option) => option.value),
      )]));
      const containsSelectedOptionList = (segments: PracticeDocumentationSegmentInput[] | undefined): boolean =>
        segments?.some((segment) => segment.kind === "selectedOptionList" ||
          (segment.kind === "conditional" && containsSelectedOptionList(segment.segments))) ?? false;
      const validateRepeatableSegments = (
        segments: PracticeDocumentationSegmentInput[],
        group?: PracticeDocumentationRepeatableVariantInput,
        allowConditionalList = false,
      ): void => {
        for (const segment of segments) {
          if (segment.kind === "conditionalFieldList") {
            if (!allowConditionalList) throw new Error("Bedingte Aufzählungen benötigen einen Feldausgabetext der Wiederholungsvariante.");
            validateList(segment, (id) => repeatableFieldIds.has(id), (id) => repeatableOptions.get(id) ?? new Set());
            continue;
          }
          if (segment.kind === "answerRef" && !repeatableFieldIds.has(segment.fieldId)) {
            throw new Error("Der Ausgabetext verweist auf ein unbekanntes Wiederholungsfeld.");
          }
          if (segment.kind === "selectedOptionList") {
            const field = repeatableFieldById.get(segment.fieldId);
            if (!group || field?.type !== "multi_select") {
              throw new Error("Aufzählungen im Fließtext benötigen ein Mehrfachauswahlfeld in einer Ausgabevariante.");
            }
            const optionOutputs = group.optionTexts?.[segment.fieldId] ?? {};
            for (const option of field.options ?? []) {
              const output = optionOutputs[option.value];
              if (!hasVariantOutputConfiguration(output)) {
                throw new Error("Für jede Option der Fließtext-Aufzählung muss ein Ausgabetext oder ‚keine Ausgabe‘ festgelegt sein.");
              }
              if (output?.outputMode !== "none" && containsSelectedOptionList(output.documentationSegments)) {
                throw new Error("Optionsfragmente einer Fließtext-Aufzählung dürfen keine weitere Fließtext-Aufzählung enthalten.");
              }
            }
            continue;
          }
          if (segment.kind === "conditional") {
            if (!repeatableFieldIds.has(segment.fieldId) || !(repeatableOptions.get(segment.fieldId)?.has(segment.optionValue) ?? false)) {
              throw new Error("Die bedingte Ausgabe verweist auf ein unbekanntes Wiederholungsfeld oder Auswahlwert.");
            }
            validateRepeatableSegments(segment.segments, group);
          }
        }
      };
      for (const field of additionalFields) validateRepeatableSegments(field.documentationSegments ?? []);
      for (const variant of Object.values(value.outputVariants ?? {})) {
        if (variant.repeatableGroups && Object.keys(variant.repeatableGroups).some((groupId) => groupId !== "__primary")) {
          throw new Error("Die Ausgabevariante verweist auf eine unbekannte Wiederholungsgruppe.");
        }
        for (const group of Object.values(variant.repeatableGroups ?? {})) {
          validateGroupingFields(group, (key) => repeatableFieldById.get(key)?.type);
          for (const fieldId of Object.keys(group.fieldTexts ?? {})) {
            if (!repeatableFieldIds.has(fieldId)) throw new Error("Die Ausgabevariante verweist auf ein unbekanntes Wiederholungsfeld.");
          }
          for (const [fieldId, optionOutputs] of Object.entries(group.optionTexts ?? {})) {
            const field = repeatableFieldById.get(fieldId);
            if (!field) throw new Error("Die Ausgabevariante verweist auf ein unbekanntes Wiederholungsfeld.");
            const validValues = repeatableOptions.get(fieldId) ?? new Set<string>();
            if (Object.keys(optionOutputs).some((optionValue) => !validValues.has(optionValue))) {
              throw new Error("Die Ausgabevariante verweist auf eine unbekannte Wiederholungsoption.");
            }
          }
          for (const output of Object.values(group.fieldTexts ?? {})) validateRepeatableSegments(output.documentationSegments ?? [], group, true);
          for (const output of Object.values(group.optionTexts ?? {}).flatMap((options) => Object.values(options))) {
            validateRepeatableSegments(output.documentationSegments ?? [], group);
          }
        }
      }
    } else if (Object.values(value.outputVariants ?? {}).some((variant) => variant.repeatableGroups)) {
      throw new Error("Wiederholungs-Ausgabevarianten sind nur für Detailblöcke zulässig.");
    }
    const containsSelectedOptionList = (segments: PracticeDocumentationSegmentInput[] | undefined): boolean =>
      segments?.some((segment) => segment.kind === "selectedOptionList" ||
        (segment.kind === "conditional" && containsSelectedOptionList(segment.segments))) ?? false;
    const validateSegments = (
      segments: PracticeDocumentationSegmentInput[],
      currentIndex: number,
      optionTexts?: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>>,
      allowConditionalList = false,
    ): void => {
      for (const segment of segments) {
        if (segment.kind === "conditionalFieldList") {
          if (!allowConditionalList) throw new Error("Bedingte Aufzählungen benötigen den gemeinsamen Text einer Ausgabevariante.");
          validateList(segment, (id) => questionIds.has(id) && (id !== "__primary" || normalizedType !== "repeatable"), (id) => {
            const type = additionalFields.find((field) => field.id === id)?.type;
            return type === "yes_no" ? new Set(["ja", "nein"]) : type === "checkbox" ? new Set(["ja"]) : optionValuesFor(id);
          });
          continue;
        }
        if (segment.kind === "answerRef") {
          if (segment.fieldId !== "__primary" && !fieldIds.has(segment.fieldId)) throw new Error("Der Ausgabetext verweist auf eine unbekannte Zusatzangabe.");
          continue;
        }
        if (segment.kind === "selectedOptionList") {
          const sourceField = additionalFields.find((field) => field.id === segment.fieldId);
          const isPrimaryMultiSelect = segment.fieldId === "__primary" && normalizedType === "list";
          if (!optionTexts || (!isPrimaryMultiSelect && sourceField?.type !== "multi_select")) {
            throw new Error("Aufzählungen im Fließtext benötigen ein Mehrfachauswahlfeld in einer Ausgabevariante.");
          }
          const sourceValues = isPrimaryMultiSelect
            ? (value.options ?? []).map((option) => option.value ?? option.label)
            : (sourceField?.options ?? []).map((option) => option.value);
          const outputs = optionTexts[segment.fieldId] ?? {};
          for (const optionValue of sourceValues) {
            const output = outputs[optionValue];
            if (!hasVariantOutputConfiguration(output)) {
              throw new Error("Für jede Option der Fließtext-Aufzählung muss ein Ausgabetext oder ‚keine Ausgabe‘ festgelegt sein.");
            }
            if (output?.outputMode !== "none" && containsSelectedOptionList(output.documentationSegments)) {
              throw new Error("Optionsfragmente einer Fließtext-Aufzählung dürfen keine weitere Fließtext-Aufzählung enthalten.");
            }
          }
          continue;
        }
        if (segment.kind === "conditional") {
          assertPreviousQuestion(segment.fieldId, currentIndex + 1);
          if (!optionValuesFor(segment.fieldId).has(segment.optionValue)) {
            throw new Error("Die bedingte Ausgabe verweist auf einen unbekannten Auswahlwert.");
          }
          validateSegments(segment.segments, currentIndex + 1, optionTexts, allowConditionalList);
        }
      }
    };
    for (const option of value.options ?? []) validateSegments(option.documentationSegments ?? [], additionalFields.length);
    if (value.documentationSegments) validateSegments(value.documentationSegments, additionalFields.length);
    const validFieldIds = new Set(["__primary", ...fieldIds]);
    for (const variant of Object.values(value.outputVariants ?? {})) {
      if (variant.documentationSegments) validateSegments(variant.documentationSegments, additionalFields.length, variant.optionTexts, normalizedType !== "repeatable");
      for (const [fieldId, output] of Object.entries(variant.fieldTexts ?? {})) {
        if (!validFieldIds.has(fieldId)) throw new Error("Eine Ausgabevariante verweist auf ein unbekanntes Feld.");
        if (output.documentationSegments) validateSegments(output.documentationSegments, additionalFields.length, variant.optionTexts);
      }
      for (const [fieldId, optionOutputs] of Object.entries(variant.optionTexts ?? {})) {
        if (!validFieldIds.has(fieldId)) throw new Error("Eine Ausgabevariante verweist auf unbekannte Auswahlfelder.");
        const sourceField = additionalFields.find((field) => field.id === fieldId);
        const sourceOptions = fieldId === "__primary" ? value.options ?? [] : sourceField?.options ?? [];
        const sourceValues = new Set(sourceOptions.map((option) => option.value ?? option.label));
        if (Object.keys(optionOutputs).some((optionValue) => !sourceValues.has(optionValue))) {
          throw new Error("Eine Ausgabevariante verweist auf eine unbekannte Auswahloption.");
        }
        for (const output of Object.values(optionOutputs)) {
          if (output.documentationSegments) validateSegments(output.documentationSegments, additionalFields.length, variant.optionTexts);
        }
      }
    }
    return { ok: true, value };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : "Ungültiger Dokumentationsbaustein." };
  }
}

function createId(prefix: "block" | "question" | "option" | "field") {
  return `practice_${prefix}_${crypto.randomUUID()}`;
}

function questionForInput(
  input: PracticeDocumentationBlockInput,
  existing?: QuestionDefinition,
): QuestionDefinition {
  const id = existing?.id ?? createId("question");
  const common = {
    id,
    text: input.text ?? input.title,
    required: input.required === true,
    ...(input.helperText ? { helperText: input.helperText } : {}),
  };
  if (input.blockType === "repeatable") {
    return {
      ...common,
      text: input.title,
      type: "repeatable_group",
      groupSchema: [],
      maxEntries: undefined,
      unlimitedEntries: true,
      addEntryLabel: "+ Weiteren Eintrag hinzufügen",
      documentationItemType: "listItem",
    };
  }
  if (input.blockType === "text") {
    return {
      ...common,
      type: "textarea",
      maxLength: 1000,
      documentationItemType: "bodyText",
      omitDocumentationLabel: true,
      documentationSegments: [{ kind: "answerRef", questionId: id }],
    };
  }
  if (input.blockType === "paragraph") {
    return {
      ...common,
      text: input.title,
      type: "textarea",
      required: false,
      documentationText: input.text,
      documentationItemType: "bodyText",
      omitDocumentationLabel: true,
    };
  }
  if (input.blockType === "measurement") {
    return { ...common, text: input.title, type: "number", step: 0.1, ...(input.unit ? { unit: input.unit } : {}), documentationItemType: "measurement" };
  }
  if (input.blockType === "month") {
    return { ...common, text: input.title, type: "month" };
  }
  if (input.blockType === "hint") {
    return {
      ...common,
      type: "textarea",
      maxLength: 1000,
      documentationItemType: "freeText",
      omitDocumentationLabel: true,
      documentationSegments: [{ kind: "answerRef", questionId: id }],
    };
  }
  const options: QuestionOption[] = (input.options ?? []).map((option) => ({
    value: option.value || createId("option"),
    label: option.label,
    documentationText: option.documentationText,
  }));
  return {
    ...common,
    text: input.title,
    type: input.blockType === "selection" ? "select" : "multi_select",
    options,
    ...(input.sharedDocumentationText ? { sharedDocumentationText: input.sharedDocumentationText } : {}),
    documentationItemType: input.documentationItemType ?? (input.blockType === "list" ? "listItem" : "bodyText"),
  };
}

function questionTypeForField(type: PracticeDocumentationAdditionalFieldInput["type"]): QuestionDefinition["type"] {
  return type === "checkbox" ? "confirmation" : type;
}

function isLabelOnlyRepeatableDocumentationText(field: {
  label: string;
  documentationText?: string;
}): boolean {
  const label = field.label.trim();
  const documentationText = field.documentationText?.trim();
  return Boolean(
    documentationText &&
    (documentationText === label || documentationText === `${label}:`),
  );
}

function normalizeRepeatableFieldDocumentation(
  field: RepeatableGroupFieldDef,
): RepeatableGroupFieldDef {
  if (field.documentationSegments || !isLabelOnlyRepeatableDocumentationText(field)) {
    return field;
  }
  return {
    ...field,
    documentationText: undefined,
    documentationSegments: [
      { kind: "text", text: `${field.label.trim()}: ` },
      { kind: "fieldRef", fieldKey: field.key },
    ],
  };
}

function normalizeRepeatableFieldCondition(
  field: RepeatableGroupFieldDef,
  sourceFields: Map<string, { type: string }>,
): RepeatableGroupFieldDef {
  if (!field.conditionalOn || field.conditionalValue !== undefined || field.conditionalValues !== undefined) {
    return field;
  }
  if (sourceFields.get(field.conditionalOn)?.type !== "yes_no") return field;
  return { ...field, conditionalValue: "ja" };
}

export function buildPracticeDocumentationBlockDefinition(
  input: PracticeDocumentationBlockInput,
  existing?: PracticeDocumentationBlockDefinition,
): PracticeDocumentationBlockDefinition {
  if (input.blockType === "repeatable") {
    input = {
      ...input,
      additionalFields: (input.additionalFields ?? []).map((field) => ({
        ...field,
        id: field.id ?? createId("field"),
      })),
    };
  }
  const blockId = existing?.block.id ?? createId("block");
  const primaryQuestion = questionForInput(input, existing?.questions[0]);
  const existingAdditional = new Map(
    (existing?.questions.slice(1) ?? []).map((question) => [question.id, question]),
  );
  const additionalQuestions = (input.additionalFields ?? []).map((field) => {
    const fieldId = field.id ?? createId("field");
    const existingQuestion = existingAdditional.get(fieldId);
    return {
      id: existingQuestion?.id ?? fieldId,
      text: field.label,
      type: questionTypeForField(field.type),
      required: field.required === true,
      ...(field.type === "select" ? { options: field.options } : {}),
      ...(field.type === "multi_select" ? { options: field.options } : {}),
      ...(field.maxLength ? { maxLength: field.maxLength } : {}),
      ...(field.unit ? { unit: field.unit } : {}),
      ...(field.helperText ? { helperText: field.helperText } : {}),
    } satisfies QuestionDefinition;
  });
  const allQuestions = [primaryQuestion, ...additionalQuestions];
  if (input.blockType === "repeatable") {
    const sourceFields = new Map((input.additionalFields ?? []).flatMap((field) => field.id ? [[field.id, field] as const] : []));
    const groupSchema: RepeatableGroupFieldDef[] = (input.additionalFields ?? []).map((field, index) => {
      const fieldId = field.id ?? `field_${index}`;
      const mapSegment = (segment: PracticeDocumentationSegmentInput): RepeatableDocumentationSegment => {
        if (segment.kind === "conditionalFieldList") return segment;
        if (segment.kind === "text") return segment;
        if (segment.kind === "answerRef") return { kind: "fieldRef", fieldKey: segment.fieldId };
        if (segment.kind === "selectedOptionList") return {
          kind: "selectedOptionList",
          fieldKey: segment.fieldId,
          ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
          ...(segment.prefix ? { prefix: segment.prefix } : {}),
          ...(segment.suffix ? { suffix: segment.suffix } : {}),
          ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
        };
        return {
          kind: "conditional",
          fieldKey: segment.fieldId,
          optionValue: segment.optionValue,
          segments: segment.segments.map(mapSegment),
        };
      };
      return normalizeRepeatableFieldCondition(normalizeRepeatableFieldDocumentation({
        key: fieldId,
        label: field.label,
        type: field.type,
        required: field.required === true,
        ...(field.maxLength ? { maxLength: field.maxLength } : {}),
        ...(field.options ? { options: field.options } : {}),
        ...(field.disclosureLabel ? { disclosureLabel: field.disclosureLabel } : {}),
        ...(field.helperText || field.unit ? {
          helperText: [field.helperText, field.unit].filter(Boolean).join(" · "),
        } : {}),
        ...(field.documentationText ? { documentationText: field.documentationText } : {}),
        ...(field.documentationSegments ? { documentationSegments: field.documentationSegments.map(mapSegment) } : {}),
        ...(field.showForFieldId ? { conditionalOn: field.showForFieldId } : {}),
        ...(field.showForOptionValues?.length === 1 ? { conditionalValue: field.showForOptionValues[0] } : {}),
        ...(field.showForOptionValues && field.showForOptionValues.length > 1 ? { conditionalValues: field.showForOptionValues } : {}),
      }), sourceFields);
    });
    const repeatableQuestion: QuestionDefinition = {
      ...primaryQuestion,
      type: "repeatable_group",
      groupSchema,
      maxEntries: undefined,
      unlimitedEntries: true,
      addEntryLabel: "+ Weiteren Eintrag hinzufügen",
    };
    return {
      schemaVersion: PRACTICE_DOCUMENTATION_BLOCK_SCHEMA_VERSION,
      visibleType: input.blockType,
      allowedTemplateCategories: normalizeAllowedTemplateCategories(input.allowedTemplateCategories),
      ...(input.outputVariants ? { outputVariants: structuredClone(input.outputVariants) } : {}),
      block: { id: blockId, label: input.title, displayOrder: 0, questionIds: [repeatableQuestion.id], documentationItemType: "bodyText" },
      questions: [repeatableQuestion],
    };
  }
  const fieldQuestionIds = new Map((input.additionalFields ?? []).map((field, index) => [field.id ?? `__new_${index}`, additionalQuestions[index].id]));
  const sourceQuestionId = (field: PracticeDocumentationAdditionalFieldInput) => field.showForFieldId
    ? fieldQuestionIds.get(field.showForFieldId) ?? primaryQuestion.id
    : primaryQuestion.id;
  const rules: ConditionalRule[] = (input.additionalFields ?? []).flatMap((field, index) => {
    const questionId = fieldQuestionIds.get(field.id ?? `__new_${index}`)!;
    return (field.showForOptionValues ?? []).map((inputOptionValue) => {
      const sourceField = field.showForFieldId ? input.additionalFields?.find((candidate) => candidate.id === field.showForFieldId) : undefined;
      const sourceOptions = sourceField?.options ?? input.options;
      const sourceOptionIndex = sourceOptions?.findIndex((option) => (option.value ?? option.label) === inputOptionValue) ?? -1;
      const optionValue = sourceField?.options?.[sourceOptionIndex]?.value ?? getQuestionOptionValue(primaryQuestion.options?.[sourceOptionIndex] ?? inputOptionValue);
      const operator: ConditionOperator = sourceField?.type === "select"
        ? "equals"
        : primaryQuestion.type === "multi_select"
          ? "contains"
          : "equals";
      return {
      action: "showQuestion" as const,
      targetId: questionId,
      condition: {
        target: { kind: "question" as const, questionId: sourceQuestionId(field) },
          operator,
        value: optionValue,
      },
      };
    });
  });
  const options = (primaryQuestion.options ?? []).map((option) => {
    if (typeof option === "string") return option;
    const inputOption = (input.options ?? []).find((candidate) => candidate.label === option.label || candidate.value === option.value);
    const mapSegment = (segment: PracticeDocumentationSegmentInput): DocumentationSegment => {
      if (segment.kind === "conditionalFieldList") return segment;
      if (segment.kind === "text") return segment;
      if (segment.kind === "answerRef") return { kind: "answerRef", questionId: fieldQuestionIds.get(segment.fieldId) ?? "" };
      if (segment.kind === "selectedOptionList") return {
        kind: "selectedOptionList",
        questionId: segment.fieldId === "__primary" ? primaryQuestion.id : fieldQuestionIds.get(segment.fieldId) ?? "",
        ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
        ...(segment.prefix ? { prefix: segment.prefix } : {}),
        ...(segment.suffix ? { suffix: segment.suffix } : {}),
        ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
      };
      const sourceField = segment.fieldId === "__primary"
        ? undefined
        : input.additionalFields?.find((field) => field.id === segment.fieldId);
      const sourceOptions = sourceField?.options ?? input.options ?? [];
      const sourceIndex = sourceOptions.findIndex((option) => (option.value ?? option.label) === segment.optionValue);
      const optionValue = sourceField?.options?.[sourceIndex]?.value
        ?? getQuestionOptionValue(primaryQuestion.options?.[sourceIndex] ?? segment.optionValue);
      return {
        kind: "conditional",
        questionId: segment.fieldId === "__primary" ? primaryQuestion.id : fieldQuestionIds.get(segment.fieldId) ?? "",
        optionValue,
        segments: segment.segments.map(mapSegment),
      };
    };
    const segments: DocumentationSegment[] | undefined = inputOption?.documentationSegments?.map(mapSegment);
    return {
      ...option,
      ...(segments?.every((segment) => segment.kind === "text" || segment.kind === "conditionalFieldList" || segment.questionId) ? { documentationSegments: segments } : {}),
    };
  });
  const mapPrimarySegment = (segment: PracticeDocumentationSegmentInput): DocumentationSegment => {
    if (segment.kind === "conditionalFieldList") return segment;
    if (segment.kind === "text") return segment;
    if (segment.kind === "answerRef") {
      return { kind: "answerRef", questionId: segment.fieldId === "__primary" ? primaryQuestion.id : fieldQuestionIds.get(segment.fieldId) ?? "" };
    }
    if (segment.kind === "selectedOptionList") {
      return {
        kind: "selectedOptionList",
        questionId: segment.fieldId === "__primary" ? primaryQuestion.id : fieldQuestionIds.get(segment.fieldId) ?? "",
        ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
        ...(segment.prefix ? { prefix: segment.prefix } : {}),
        ...(segment.suffix ? { suffix: segment.suffix } : {}),
        ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
      };
    }
    const sourceField = segment.fieldId === "__primary"
      ? undefined
      : input.additionalFields?.find((field) => field.id === segment.fieldId);
    const sourceOptions = sourceField?.options ?? input.options ?? [];
    const sourceIndex = sourceOptions.findIndex((option) => (option.value ?? option.label) === segment.optionValue);
    const optionValue = sourceField?.options?.[sourceIndex]?.value
      ?? getQuestionOptionValue(primaryQuestion.options?.[sourceIndex] ?? segment.optionValue);
    return {
      kind: "conditional",
      questionId: segment.fieldId === "__primary" ? primaryQuestion.id : fieldQuestionIds.get(segment.fieldId) ?? "",
      optionValue,
      segments: segment.segments.map(mapPrimarySegment),
    };
  };
  const primaryDocumentationSegments = input.documentationSegments?.map(mapPrimarySegment);
  const block: QuestionnaireBlock = {
    id: blockId,
    label: input.title,
    displayOrder: 0,
    questionIds: allQuestions.map((question) => question.id),
    ...(input.documentationItemType ? { documentationItemType: input.documentationItemType } : {}),
    ...(rules.length > 0 ? { conditionalRules: rules } : {}),
  };
  return {
    schemaVersion: PRACTICE_DOCUMENTATION_BLOCK_SCHEMA_VERSION,
    visibleType: input.blockType,
    allowedTemplateCategories: normalizeAllowedTemplateCategories(input.allowedTemplateCategories),
    ...(input.outputVariants ? { outputVariants: structuredClone(input.outputVariants) } : {}),
    block: {
      ...block,
      documentationItemType: input.blockType === "measurement" ? "measurement"
        : input.documentationItemType ?? (input.blockType === "list" ? "listItem" : "bodyText"),
    },
    questions: allQuestions.map((question) => question.id === primaryQuestion.id
      ? { ...question, options, ...(primaryDocumentationSegments ? { documentationSegments: primaryDocumentationSegments } : {}) }
      : question),
  };
}

function validateGroupingFields(group: PracticeDocumentationRepeatableVariantInput, fieldType: (key: string) => string | undefined) {
  for (const key of group.groupByFieldKeys ?? []) {
    const type = fieldType(key);
    if (type !== "select" && type !== "multi_select") {
      throw new Error("Gruppierungsfelder müssen vorhandene Einfach- oder Mehrfachauswahlen sein.");
    }
  }
}

export function parsePracticeDocumentationBlockDefinition(raw: unknown): PracticeDocumentationBlockDefinition {
  if (!isRecord(raw) || raw.schemaVersion !== PRACTICE_DOCUMENTATION_BLOCK_SCHEMA_VERSION ||
    typeof raw.visibleType !== "string" || !BLOCK_TYPES.includes(raw.visibleType as PracticeDocumentationBlockType) ||
    !isRecord(raw.block) || !Array.isArray(raw.questions) || raw.questions.length === 0) {
    throw new Error("Ungültige gespeicherte Bausteindefinition.");
  }
  const definition = structuredClone(raw) as PracticeDocumentationBlockDefinition;
  const outputVariants = normalizeOutputVariants(definition.outputVariants, definition.block.label, [], []);
  if (outputVariants) definition.outputVariants = outputVariants;
  else delete definition.outputVariants;
  if (!ID_PATTERN.test(definition.block.id) || !definition.block.label.trim() ||
    definition.block.questionIds.length === 0 ||
    definition.questions.some((question) => !ID_PATTERN.test(question.id)) ||
    definition.block.questionIds.some((id) => !definition.questions.some((question) => question.id === id))) {
    throw new Error("Ungültige gespeicherte Bausteindefinition.");
  }
  const repeatableQuestion = definition.questions.find((question) => question.type === "repeatable_group");
  for (const variant of Object.values(definition.outputVariants ?? {})) {
    if (variant.repeatableGroups && definition.visibleType !== "repeatable") {
      throw new Error("Wiederholungs-Ausgabevarianten sind nur für Detailblöcke zulässig.");
    }
    for (const [groupId, group] of Object.entries(variant.repeatableGroups ?? {})) {
      if (!repeatableQuestion || (groupId !== "__primary" && groupId !== repeatableQuestion.id)) {
        throw new Error("Eine Ausgabevariante verweist auf eine unbekannte Wiederholungsgruppe.");
      }
      const schema = repeatableQuestion.groupSchema ?? [];
      const fieldsByKey = new Map(schema.map((field) => [field.key, field]));
      validateGroupingFields(group, (key) => fieldsByKey.get(key)?.type);
      const validOptionValues = (fieldKey: string): Set<string> => {
        const field = fieldsByKey.get(fieldKey);
        if (field?.type === "yes_no") return new Set(["ja", "nein"]);
        if (field?.type === "checkbox") return new Set(["ja"]);
        return new Set((field?.options ?? []).map(getQuestionOptionValue));
      };
      const validateSegments = (segments: PracticeDocumentationSegmentInput[] | undefined): void => {
        for (const segment of segments ?? []) {
          if (segment.kind === "answerRef") {
            if (!fieldsByKey.has(segment.fieldId)) throw new Error("Eine Ausgabevariante verweist auf ein unbekanntes Wiederholungsfeld.");
          } else if (segment.kind === "conditional") {
            if (!fieldsByKey.has(segment.fieldId) || !validOptionValues(segment.fieldId).has(segment.optionValue)) {
              throw new Error("Eine Ausgabevariante verweist auf ein unbekanntes Wiederholungsfeld oder Auswahlwert.");
            }
            validateSegments(segment.segments);
          }
        }
      };
      for (const fieldKey of Object.keys(group.fieldTexts ?? {})) {
        if (!fieldsByKey.has(fieldKey)) throw new Error("Eine Ausgabevariante verweist auf ein unbekanntes Wiederholungsfeld.");
      }
      for (const [fieldKey, options] of Object.entries(group.optionTexts ?? {})) {
        if (!fieldsByKey.has(fieldKey) || Object.keys(options).some((value) => !validOptionValues(fieldKey).has(value))) {
          throw new Error("Eine Ausgabevariante verweist auf ein unbekanntes Wiederholungsfeld oder eine unbekannte Auswahloption.");
        }
      }
      for (const output of [
        ...Object.values(group.fieldTexts ?? {}),
        ...Object.values(group.optionTexts ?? {}).flatMap((options) => Object.values(options)),
      ]) validateSegments(output.documentationSegments);
    }
  }
  definition.allowedTemplateCategories = normalizeAllowedTemplateCategories(definition.allowedTemplateCategories);
  return definition;
}

export function clonePracticeDocumentationBlockDefinition(raw: unknown): PracticeDocumentationBlockDefinition {
  const definition = structuredClone(parsePracticeDocumentationBlockDefinition(raw));
  const originalBlockId = definition.block.id;
  const blockId = createId("block");
  const questionIdMap = new Map(definition.questions.map((question) => [question.id, createId("question")]));
  const repeatableFieldIdMap = new Map(
    definition.questions.flatMap((question) => (question.groupSchema ?? []).map((field) => [
      field.key,
      createId("field"),
    ] as const)),
  );
  const fieldIdMap = new Map([...questionIdMap, ...repeatableFieldIdMap]);
  const questionId = (id: string) => questionIdMap.get(id) ?? id;
  const fieldId = (id: string) => id === "__primary" ? id : fieldIdMap.get(id) ?? id;

  const mapQuestionSegments = (
    segments: DocumentationSegment[] | undefined,
  ): DocumentationSegment[] | undefined => segments?.map((segment) => {
    if (segment.kind === "conditionalFieldList") return mapConditionalFieldList(segment, questionId);
    if (segment.kind === "text") return segment;
    if (segment.kind === "conditional") {
      return {
        ...segment,
        questionId: questionId(segment.questionId),
        segments: mapQuestionSegments(segment.segments) ?? [],
      };
    }
    return { ...segment, questionId: questionId(segment.questionId) };
  });
  const mapRepeatableSegments = (
    segments: RepeatableDocumentationSegment[] | undefined,
  ): RepeatableDocumentationSegment[] | undefined => segments?.map((segment) => {
    if (segment.kind === "conditionalFieldList") return mapConditionalFieldList(segment, fieldId);
    if (segment.kind === "text") return segment;
    if (segment.kind === "conditional") {
      return {
        ...segment,
        fieldKey: fieldId(segment.fieldKey),
        segments: mapRepeatableSegments(segment.segments) ?? [],
      };
    }
    return { ...segment, fieldKey: fieldId(segment.fieldKey) };
  });
  const mapOutputSegments = (
    segments: PracticeDocumentationSegmentInput[] | undefined,
  ): PracticeDocumentationSegmentInput[] | undefined => segments?.map((segment) => {
    if (segment.kind === "conditionalFieldList") return mapConditionalFieldList(segment, fieldId);
    if (segment.kind === "text") return segment;
    if (segment.kind === "conditional") {
      return {
        ...segment,
        fieldId: fieldId(segment.fieldId),
        segments: mapOutputSegments(segment.segments) ?? [],
      };
    }
    return { ...segment, fieldId: fieldId(segment.fieldId) };
  });
  const mapQuestionOptions = (options: QuestionDefinition["options"]) => options?.map((option) =>
    typeof option === "string" ? option : {
      ...option,
      ...(option.documentationSegments
        ? { documentationSegments: mapQuestionSegments(option.documentationSegments) }
        : {}),
    },
  );
  const mapSingleCondition = (condition: Condition): Condition => condition.target.kind === "question"
      ? { ...condition, target: { ...condition.target, questionId: questionId(condition.target.questionId) } }
      : condition;
  const mapCondition = (condition: ConditionGroup): ConditionGroup => {
    if ("mode" in condition) {
      return { ...condition, conditions: condition.conditions.map(mapSingleCondition) };
    }
    return mapSingleCondition(condition);
  };
  const mapOutputText = (output: PracticeDocumentationVariantOutputTextInput) => ({
    ...output,
    ...(output.documentationSegments
      ? { documentationSegments: mapOutputSegments(output.documentationSegments) }
      : {}),
  });
  const mapOutputFieldMap = (
    outputs: Record<string, PracticeDocumentationVariantOutputTextInput> | undefined,
  ) => outputs && Object.fromEntries(Object.entries(outputs).map(([id, output]) => [fieldId(id), mapOutputText(output)]));
  const mapOutputOptionMap = (
    outputs: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> | undefined,
  ) => outputs && Object.fromEntries(Object.entries(outputs).map(([id, options]) => [
    fieldId(id),
    Object.fromEntries(Object.entries(options).map(([value, output]) => [value, mapOutputText(output)])),
  ]));

  definition.block = {
    ...definition.block,
    id: blockId,
    questionIds: definition.block.questionIds.map(questionId),
    ...(definition.block.prerequisiteQuestionIds
      ? { prerequisiteQuestionIds: definition.block.prerequisiteQuestionIds.map(questionId) }
      : {}),
    ...(definition.block.documentationPresentation ? {
      documentationPresentation: {
        ...definition.block.documentationPresentation,
        items: definition.block.documentationPresentation.items.map((item) => ({
          ...item,
          questionIds: item.questionIds.map(questionId),
        })),
      },
    } : {}),
    ...(definition.block.conditionalRules ? {
      conditionalRules: definition.block.conditionalRules.map((rule) => ({
        ...rule,
        targetId: questionIdMap.get(rule.targetId) ?? (rule.targetId === originalBlockId ? blockId : rule.targetId),
        condition: mapCondition(rule.condition),
      })),
    } : {}),
  };
  definition.questions = definition.questions.map((question) => ({
    ...question,
    id: questionId(question.id),
    ...(question.options ? { options: mapQuestionOptions(question.options) } : {}),
    ...(question.documentationSegments
      ? { documentationSegments: mapQuestionSegments(question.documentationSegments) }
      : {}),
    ...(question.groupSchema ? {
      groupSchema: question.groupSchema.map((field) => ({
        ...field,
        key: fieldId(field.key),
        ...(field.options ? { options: mapQuestionOptions(field.options) } : {}),
        ...(field.conditionalOn ? { conditionalOn: fieldId(field.conditionalOn) } : {}),
        ...(field.documentationSegments
          ? { documentationSegments: mapRepeatableSegments(field.documentationSegments) }
          : {}),
      })),
    } : {}),
  }));
  if (definition.outputVariants) {
    definition.outputVariants = Object.fromEntries(Object.entries(definition.outputVariants).map(([variantId, variant]) => [
      variantId,
      {
        ...variant,
        ...(variant.documentationSegments
          ? { documentationSegments: mapOutputSegments(variant.documentationSegments) }
          : {}),
        ...(variant.fieldTexts ? { fieldTexts: mapOutputFieldMap(variant.fieldTexts) } : {}),
        ...(variant.optionTexts ? { optionTexts: mapOutputOptionMap(variant.optionTexts) } : {}),
        ...(variant.repeatableGroups ? {
          repeatableGroups: Object.fromEntries(Object.entries(variant.repeatableGroups).map(([groupId, group]) => [
            groupId === "__primary" ? groupId : questionId(groupId),
            {
              ...group,
              ...(group.groupByFieldKeys ? { groupByFieldKeys: group.groupByFieldKeys.map(fieldId) } : {}),
              ...(group.fieldTexts ? { fieldTexts: mapOutputFieldMap(group.fieldTexts) } : {}),
              ...(group.optionTexts ? { optionTexts: mapOutputOptionMap(group.optionTexts) } : {}),
            },
          ])),
        } : {}),
      },
    ]));
  }
  return definition;
}

function freezeDocumentationOutputVariants(
  definition: PracticeDocumentationBlockDefinition,
): FrozenBlock["documentationOutputVariants"] {
  if (!definition.outputVariants) return undefined;
  const questionForField = (fieldId: string) => {
    if (fieldId === "__primary") return definition.questions[0];
    const newFieldMatch = /^__new_(\d+)$/.exec(fieldId);
    if (newFieldMatch) return definition.questions[Number(newFieldMatch[1]) + 1];
    return definition.questions.find((question) => question.id === fieldId);
  };
  const questionIdForField = (fieldId: string) => questionForField(fieldId)?.id ?? fieldId;
  const optionValueForField = (fieldId: string, value: string) => {
    const options = questionForField(fieldId)?.options ?? [];
    const option = options.find((candidate) => (
      getQuestionOptionValue(candidate) === value ||
      (typeof candidate !== "string" && candidate.label === value)
    ));
    return option ? getQuestionOptionValue(option) : value;
  };
  const mapSegments = (segments: PracticeDocumentationSegmentInput[]): DocumentationSegment[] =>
    segments.map((segment) => {
      if (segment.kind === "conditionalFieldList") return mapConditionalFieldList(segment, questionIdForField, optionValueForField);
      if (segment.kind === "text") return segment;
      if (segment.kind === "answerRef") {
        return { kind: "answerRef", questionId: questionIdForField(segment.fieldId) };
      }
      if (segment.kind === "selectedOptionList") {
        return {
          kind: "selectedOptionList",
          questionId: questionIdForField(segment.fieldId),
          ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
          ...(segment.prefix ? { prefix: segment.prefix } : {}),
          ...(segment.suffix ? { suffix: segment.suffix } : {}),
          ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
        };
      }
      return {
        kind: "conditional",
        questionId: questionIdForField(segment.fieldId),
        optionValue: optionValueForField(segment.fieldId, segment.optionValue),
        segments: mapSegments(segment.segments),
      };
    });
  const mapOutputText = (output: PracticeDocumentationVariantOutputTextInput) => ({
    ...(output.outputMode ? { outputMode: output.outputMode } : {}),
    ...(output.documentationText !== undefined ? { documentationText: output.documentationText } : {}),
    ...(output.documentationSegments
      ? { documentationSegments: mapSegments(output.documentationSegments) }
      : {}),
  });
  const mapRepeatableSegments = (
    segments: PracticeDocumentationSegmentInput[],
    groupSchema: RepeatableGroupFieldDef[],
  ): RepeatableDocumentationSegment[] => segments.map((segment) => {
    if (segment.kind === "conditionalFieldList") return segment;
    if (segment.kind === "text") return segment;
    const newFieldMatch = /^__new_(\d+)$/.exec(segment.fieldId);
    const field = newFieldMatch
      ? groupSchema[Number(newFieldMatch[1])]
      : groupSchema.find((candidate) => candidate.key === segment.fieldId);
    const fieldKey = field?.key ?? segment.fieldId;
    if (segment.kind === "answerRef") return { kind: "fieldRef", fieldKey };
    if (segment.kind === "selectedOptionList") return {
      kind: "selectedOptionList",
      fieldKey,
      ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
      ...(segment.prefix ? { prefix: segment.prefix } : {}),
      ...(segment.suffix ? { suffix: segment.suffix } : {}),
      ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
    };
    const option = field?.options?.find((candidate) => (
      getQuestionOptionValue(candidate) === segment.optionValue ||
      (typeof candidate !== "string" && candidate.label === segment.optionValue)
    ));
    return {
      kind: "conditional",
      fieldKey,
      optionValue: option ? getQuestionOptionValue(option) : segment.optionValue,
      segments: mapRepeatableSegments(segment.segments, groupSchema),
    };
  });
  const mapRepeatableOutputText = (
    output: PracticeDocumentationVariantOutputTextInput,
    groupSchema: RepeatableGroupFieldDef[],
  ) => ({
    ...(output.outputMode ? { outputMode: output.outputMode } : {}),
    ...(output.documentationText !== undefined ? { documentationText: output.documentationText } : {}),
    ...(output.documentationSegments
      ? { documentationSegments: mapRepeatableSegments(output.documentationSegments, groupSchema) }
      : {}),
  });

  return Object.fromEntries(Object.entries(definition.outputVariants).map(([variantId, variant]) => [
    variantId,
    {
      ...mapOutputText(variant),
      ...(variant.sharedDocumentationText !== undefined
        ? { sharedDocumentationText: variant.sharedDocumentationText }
        : {}),
      ...(variant.fieldTexts ? {
        fieldTexts: Object.fromEntries(Object.entries(variant.fieldTexts).map(([fieldId, output]) => [
          questionIdForField(fieldId), mapOutputText(output),
        ])),
      } : {}),
      ...(variant.optionTexts ? {
        optionTexts: Object.fromEntries(Object.entries(variant.optionTexts).map(([fieldId, options]) => [
          questionIdForField(fieldId), Object.fromEntries(Object.entries(options).map(([optionValue, output]) => [
            optionValueForField(fieldId, optionValue), mapOutputText(output),
          ])),
        ])),
      } : {}),
      ...(variant.repeatableGroups ? {
        repeatableGroups: Object.fromEntries(Object.entries(variant.repeatableGroups).map(([groupId, group]) => {
          const question = groupId === "__primary"
            ? definition.questions.find((item) => item.type === "repeatable_group")
            : definition.questions.find((item) => item.id === groupId && item.type === "repeatable_group");
          const resolvedGroupId = question?.id ?? groupId;
          const groupSchema = question?.groupSchema ?? [];
          const resolveFieldKey = (fieldId: string) => {
            const newFieldMatch = /^__new_(\d+)$/.exec(fieldId);
            return (newFieldMatch
              ? groupSchema[Number(newFieldMatch[1])]
              : groupSchema.find((field) => field.key === fieldId))?.key ?? fieldId;
          };
          return [resolvedGroupId, {
            ...(group.itemType ? { itemType: group.itemType } : {}),
            ...(group.inheritInstanceTexts === true ? { inheritInstanceTexts: true } : {}),
            ...(group.groupByFieldKeys ? { groupByFieldKeys: group.groupByFieldKeys.map(resolveFieldKey) } : {}),
            ...(group.fieldTexts ? {
              fieldTexts: Object.fromEntries(Object.entries(group.fieldTexts).map(([fieldId, output]) => [
                resolveFieldKey(fieldId), mapRepeatableOutputText(output, groupSchema),
              ])),
            } : {}),
            ...(group.optionTexts ? {
              optionTexts: Object.fromEntries(Object.entries(group.optionTexts).map(([fieldId, options]) => {
                const fieldKey = resolveFieldKey(fieldId);
                const field = groupSchema.find((candidate) => candidate.key === fieldKey);
                return [fieldKey, Object.fromEntries(Object.entries(options).map(([optionValue, output]) => {
                  const option = field?.options?.find((candidate) => (
                    getQuestionOptionValue(candidate) === optionValue ||
                    (typeof candidate !== "string" && candidate.label === optionValue)
                  ));
                  return [option ? getQuestionOptionValue(option) : optionValue, mapRepeatableOutputText(output, groupSchema)];
                }))];
              })),
            } : {}),
          }];
        })),
      } : {}),
      ...(variant.outputFormat ? { outputFormat: variant.outputFormat } : {}),
      ...(variant.introductionText ? { introductionText: variant.introductionText } : {}),
    },
  ]));
}

function normalizeAllowedTemplateCategories(raw: unknown): PracticeDocumentationTemplateCategory[] {
  if (!Array.isArray(raw) || raw.length === 0) return ["documentation"];
  const categories = raw.filter((category): category is PracticeDocumentationTemplateCategory =>
    category === "documentation" || category === "profile",
  );
  return categories.length > 0 ? [...new Set(categories)] : ["documentation"];
}
export function resolvePracticeDocumentationBlocks(
  definitions: Array<{ definition: unknown }>,
  layout?: Array<{ blockId: string; section: 1 | 2 | 3; order: number }>,
): FrozenBlock[] {
  const parsed = definitions.map(({ definition }) => {
    const parsedDefinition = parsePracticeDocumentationBlockDefinition(definition);
    if (parsedDefinition.visibleType !== "repeatable") return parsedDefinition;
    return {
      ...parsedDefinition,
      questions: parsedDefinition.questions.map((question) => question.type !== "repeatable_group"
        ? question
        : (() => {
            const sourceFields = new Map((question.groupSchema ?? []).map((field) => [field.key, field] as const));
            return {
              ...question,
              groupSchema: question.groupSchema?.map((field) => normalizeRepeatableFieldCondition(
                normalizeRepeatableFieldDocumentation(field),
                sourceFields,
              )),
            };
          })()),
    };
  });
  const blocks = Object.fromEntries(parsed.map((item) => [item.block.id, item.block]));
  const questions = Object.fromEntries(parsed.flatMap((item) => item.questions.map((question) => [question.id, question])));
  const order = layout?.map((item) => item.blockId) ?? parsed.map((item) => item.block.id);
  const placementById = new Map(layout?.map((item) => [item.blockId, item]) ?? []);
  return buildFrozenBlocks(order, blocks, questions, order).map((block, index) => {
    const placement = placementById.get(block.id);
    const outputVariants = parsed.find((definition) => definition.block.id === block.id)?.outputVariants;
    return {
      ...block,
      structuredHeadingVisibility: block.structuredHeadingVisibility ?? "spacingOnly",
      section: placement?.section ?? 1,
      order: placement?.order ?? index,
      outputSemantics: "documented-content-v1" as const,
      ...(outputVariants
        ? { documentationOutputVariants: freezeDocumentationOutputVariants(
            parsed.find((definition) => definition.block.id === block.id)!,
          ) }
        : {}),
    };
  });
}

export async function listPracticeDocumentationBlocks(practiceId: string, activeOnly = false) {
  return prisma.practiceDocumentationBlock.findMany({
    where: { practice_id: practiceId, ...(activeOnly ? { is_active: true } : {}) },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  });
}

export async function createPracticeDocumentationBlock(practiceId: string, input: PracticeDocumentationBlockInput) {
  const definition = buildPracticeDocumentationBlockDefinition(input);
  return prisma.practiceDocumentationBlock.create({
    data: {
      id: definition.block.id,
      practice_id: practiceId,
      title: input.title,
      block_type: input.blockType,
      definition: definition as unknown as Prisma.InputJsonValue,
    },
  });
}

export function uniquePracticeDocumentationBlockCopyTitle(title: string, existingTitles: ReadonlySet<string>): string {
  const prefix = "Kopie von ";
  let suffix = "";
  let index = 1;
  while (true) {
    const availableLength = PRACTICE_DOCUMENTATION_BLOCK_TITLE_MAX_LENGTH - prefix.length - suffix.length;
    const candidate = `${prefix}${title.slice(0, availableLength).trimEnd()}${suffix}`;
    if (!existingTitles.has(candidate)) return candidate;
    index += 1;
    suffix = ` (${index})`;
  }
}

export async function duplicatePracticeDocumentationBlock(practiceId: string, id: string) {
  const source = await prisma.practiceDocumentationBlock.findFirst({
    where: { id, practice_id: practiceId },
    select: { title: true, block_type: true, definition: true },
  });
  if (!source) return null;

  const existingBlocks = await prisma.practiceDocumentationBlock.findMany({
    where: { practice_id: practiceId },
    select: { title: true },
  });
  const title = uniquePracticeDocumentationBlockCopyTitle(
    source.title,
    new Set(existingBlocks.map((block) => block.title)),
  );
  const definition = clonePracticeDocumentationBlockDefinition(source.definition);
  return prisma.practiceDocumentationBlock.create({
    data: {
      id: definition.block.id,
      practice_id: practiceId,
      title,
      block_type: source.block_type,
      definition: definition as unknown as Prisma.InputJsonValue,
    },
  });
}

export async function updatePracticeDocumentationBlock(
  practiceId: string,
  id: string,
  input: PracticeDocumentationBlockInput | { isActive: false },
): Promise<"updated" | "not_found" | "in_use"> {
  const existing = await prisma.practiceDocumentationBlock.findFirst({
    where: { id, practice_id: practiceId },
  });
  if (!existing) return "not_found";
  if ("isActive" in input) {
    const templates = await prisma.practiceDocumentationTemplate.findMany({
      where: { practice_id: practiceId, is_active: true },
      select: { block_layout: true },
    });
    if (templates.some((template) =>
      getInternalTemplatePlacements(template.block_layout).some((item) => isRecord(item) && item.blockId === id),
    )) return "in_use";
    await prisma.practiceDocumentationBlock.updateMany({
      where: { id, practice_id: practiceId }, data: { is_active: false },
    });
    return "updated";
  }
  const definition = buildPracticeDocumentationBlockDefinition(
    input,
    parsePracticeDocumentationBlockDefinition(existing.definition),
  );
  await prisma.practiceDocumentationBlock.updateMany({
    where: { id, practice_id: practiceId },
    data: {
      title: input.title,
      block_type: input.blockType,
      definition: definition as unknown as Prisma.InputJsonValue,
    },
  });
  return "updated";
}

export async function deletePracticeDocumentationBlock(
  practiceId: string,
  id: string,
): Promise<ConfigurationDeleteResult> {
  const existing = await prisma.practiceDocumentationBlock.findFirst({
    where: { id, practice_id: practiceId },
    select: { id: true },
  });
  if (!existing) return { status: "not_found" };

  const templates = await prisma.practiceDocumentationTemplate.findMany({
    where: { practice_id: practiceId },
    select: { id: true, name: true, block_layout: true },
  });
  const dependencies = templates
    .filter((template) => getInternalTemplatePlacements(template.block_layout).some(
      (placement) => isRecord(placement) && placement.blockId === id,
    ))
    .map((template) => ({ id: template.id, name: template.name }));
  if (dependencies.length > 0) {
    return configurationDeleteConflict("Der Baustein", "Vorlagen", dependencies);
  }

  const deleted = await prisma.practiceDocumentationBlock.deleteMany({
    where: { id, practice_id: practiceId },
  });
  return deleted.count === 1 ? { status: "deleted" } : { status: "not_found" };
}