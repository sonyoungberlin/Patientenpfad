import type { SemanticDocument, SemanticDocumentItem } from "./appTextXml";
import type {
  DocumentationItemType,
  DocumentationSegment,
  QuestionDefinition,
  RepeatableDocumentationSegment,
  RepeatableGroupFieldDef,
} from "./blockCatalog";
import { computeVisibleBlockIds, computeVisibleQuestionIds } from "./conditionalLogic";
import { computeAllDerivedValues } from "./derivedValues";
import {
  formatDocumentationSegmentAnswer,
  formatRepeatableGroupFieldValue,
  isRepeatableGroupFieldVisible,
  resolveRepeatableFieldDocumentation,
} from "./formatAnswer";
import type { FrozenBlock } from "./frozenBlocks";
import { buildOptionsByQuestionId, parseMultiSelectValue } from "./multiSelect";
import { getQuestionOptionLabel, getQuestionOptionValue, getQuestionOptionValues } from "./questionOptions";
import { sortFrozenBlocksByLayout } from "./internalBlockLayout";
import { formatSelectedOptionList, resolveConditionalFieldList } from "./selectedOptionList";

type VariantOutputText = {
  outputMode?: "text" | "none";
  documentationText?: string;
  documentationSegments?: DocumentationSegment[];
};

type VariantBlockOutput = VariantOutputText & {
  outputFormat?: "lines" | "prose";
  introductionText?: string;
  sharedDocumentationText?: string;
  fieldTexts?: Record<string, VariantOutputText>;
  optionTexts?: Record<string, Record<string, VariantOutputText>>;
  repeatableGroups?: Record<string, RepeatableGroupOutput>;
};

type VariantOptionTextMap = Record<string, Record<string, VariantOutputText>>;

function hasConfiguredListFallback(
  segments: readonly (DocumentationSegment | RepeatableDocumentationSegment)[] | undefined,
): boolean {
  return segments?.some((segment) => segment.kind === "conditionalFieldList" || segment.kind === "selectedOptionList"
    ? Boolean(segment.emptyFallback)
    : segment.kind === "conditional" && hasConfiguredListFallback(segment.segments)) ?? false;
}

type RepeatableVariantOutputText = {
  outputMode?: "text" | "none";
  documentationText?: string;
  documentationSegments?: RepeatableDocumentationSegment[];
};

type RepeatableGroupOutput = {
  itemType?: Exclude<DocumentationItemType, "heading">;
  inheritInstanceTexts?: boolean;
  groupByFieldKeys?: string[];
  fieldTexts?: Record<string, RepeatableVariantOutputText>;
  optionTexts?: Record<string, Record<string, RepeatableVariantOutputText>>;
};

export type PracticeOutputProjection = {
  noteText: string;
  compactText: string;
  outputStatus: "text" | "none" | "empty" | "unconfigured";
  semanticDocument: SemanticDocument;
};

function outputText(
  output: VariantOutputText,
  questionsById: ReadonlyMap<string, QuestionDefinition>,
  answers: Record<string, string>,
  optionTexts: VariantOptionTextMap = {},
  consumedOptionOutputs?: Set<string>,
  activeOptionListSources = new Set<string>(),
  visibleQuestionIds?: ReadonlySet<string>,
  consumedListFields?: Set<string>,
): string | null {
  if (output.outputMode === "none") return null;
  if (output.documentationSegments) {
    let hasMissingAnswer = false;
    const locallyConsumedOptionOutputs = new Set<string>();
    const locallyConsumedListFields = new Set<string>();
    const resolve = (segments: DocumentationSegment[], hasActiveCondition = false): string => segments.map((segment) => {
      if (segment.kind === "text") return segment.text;
      if (segment.kind === "conditionalFieldList") {
        const source = (fieldId: string) => !visibleQuestionIds || visibleQuestionIds.has(fieldId) ? questionsById.get(fieldId) : undefined;
        const hasVisibleSource = segment.entries.some((entry) => source(entry.fieldId));
        const result = resolveConditionalFieldList(segment, (fieldId) => {
          const question = source(fieldId);
          return question ? selectedValues(question, (answers[fieldId] ?? "").trim()) : [];
        }, (fieldId) => {
          const question = source(fieldId);
          const raw = answers[fieldId]?.trim();
          if (!question || !raw) return undefined;
          if (question.type !== "multi_select" && question.type !== "select") return formatDocumentationSegmentAnswer(question, raw);
          const options = new Map((question.options ?? []).map((option) => [getQuestionOptionValue(option), getQuestionOptionLabel(option)]));
          return formatSelectedOptionList(selectedValues(question, raw).flatMap((value) => options.get(value) ?? []));
        }, Boolean(segment.emptyFallback && hasVisibleSource && hasActiveCondition));
        result.fields.forEach((fieldId) => locallyConsumedListFields.add(fieldId));
        result.optionKeys.forEach((key) => locallyConsumedOptionOutputs.add(key));
        return segment.asParagraph && result.text ? `${PARAGRAPH_BOUNDARY}${result.text}${PARAGRAPH_BOUNDARY}` : result.text;
      }
      if (segment.kind === "conditional") {
        if (visibleQuestionIds && !visibleQuestionIds.has(segment.questionId)) return "";
        const controllingQuestion = questionsById.get(segment.questionId);
        const raw = answers[segment.questionId] ?? "";
        const matches = controllingQuestion?.type === "multi_select"
          ? parseMultiSelectValue(raw, getQuestionOptionValues(controllingQuestion)).includes(segment.optionValue)
          : raw === segment.optionValue;
        return matches ? resolve(segment.segments, true) : "";
      }
      if (segment.kind === "selectedOptionList") {
        const question = questionsById.get(segment.questionId);
        const raw = (answers[segment.questionId] ?? "").trim();
        if (!question || question.type !== "multi_select" ||
          (visibleQuestionIds && !visibleQuestionIds.has(segment.questionId)) ||
          activeOptionListSources.has(segment.questionId)) {
          hasMissingAnswer = true;
          return "";
        }
        const selected = raw ? selectedValues(question, raw) : [];
        if (!selected.length) {
          if (segment.emptyFallback && hasActiveCondition) return segment.emptyFallback;
          hasMissingAnswer = true;
          return "";
        }
        const fragments: string[] = [];
        const selectedOptionKeys: string[] = [];
        const nestedConsumed = new Set<string>();
        const nestedActiveSources = new Set(activeOptionListSources).add(segment.questionId);
        let hasInvalidFragment = false;
        const emptyFallback = () => {
          selected.forEach((value) => locallyConsumedOptionOutputs.add(JSON.stringify([segment.questionId, value])));
          nestedConsumed.forEach((key) => locallyConsumedOptionOutputs.add(key));
          return hasActiveCondition ? segment.emptyFallback ?? "" : "";
        };
        for (const optionValue of selected) {
          const optionOutput = optionTexts[segment.questionId]?.[optionValue];
          if (optionOutput?.outputMode === "none") continue;
          if (!optionOutput) {
            hasInvalidFragment = true;
            continue;
          }
          const fragment = outputText(
            optionOutput,
            questionsById,
            answers,
            optionTexts,
            nestedConsumed,
            nestedActiveSources,
            visibleQuestionIds,
          );
          if (!fragment?.trim()) {
            hasInvalidFragment = true;
            continue;
          }
          fragments.push(fragment.trim());
          selectedOptionKeys.push(JSON.stringify([segment.questionId, optionValue]));
        }
        const list = formatSelectedOptionList(fragments, segment.conjunction);
        if (!list) {
          if (segment.emptyFallback) return emptyFallback();
          hasMissingAnswer = true;
          return "";
        }
        if (hasInvalidFragment) {
          hasMissingAnswer = true;
          return "";
        }
        nestedConsumed.forEach((key) => locallyConsumedOptionOutputs.add(key));
        selectedOptionKeys.forEach((key) => locallyConsumedOptionOutputs.add(key));
        return `${segment.prefix ?? ""}${list}${segment.suffix ?? ""}`;
      }
      const question = questionsById.get(segment.questionId);
      const raw = (answers[segment.questionId] ?? "").trim();
      if (!question || !raw) {
        hasMissingAnswer = true;
        return "";
      }
      return formatDocumentationSegmentAnswer(question, question.type === "multi_select" ? selectedValues(question, raw).join(", ") : raw);
    }).join("");
    const resolved = resolve(output.documentationSegments);
    if (hasMissingAnswer || !resolved.trim()) return null;
    locallyConsumedOptionOutputs.forEach((key) => consumedOptionOutputs?.add(key));
    locallyConsumedListFields.forEach((key) => consumedListFields?.add(key));
    return locallyConsumedListFields.size ? resolved.trim() : resolved;
  }
  const text = output.documentationText?.trim();
  return text || null;
}

function collectReferences(
  segments: DocumentationSegment[] | undefined,
  answers: Record<string, string>,
  questionsById: ReadonlyMap<string, QuestionDefinition>,
  result: Set<string>,
  sourceQuestionId?: string,
): void {
  for (const segment of segments ?? []) {
    if (segment.kind === "answerRef" || segment.kind === "selectedOptionList") {
      if (segment.questionId !== sourceQuestionId) result.add(segment.questionId);
    } else if (segment.kind === "conditional") {
      const question = questionsById.get(segment.questionId);
      const raw = answers[segment.questionId] ?? "";
      const matches = question?.type === "multi_select"
        ? parseMultiSelectValue(raw, getQuestionOptionValues(question)).includes(segment.optionValue)
        : raw === segment.optionValue;
      if (matches) collectReferences(segment.segments, answers, questionsById, result, sourceQuestionId);
    }
  }
}

function selectedValues(question: Pick<QuestionDefinition, "type" | "options">, raw: string): string[] {
  if (!raw.trim()) return [];
  if (question.type !== "multi_select") return [raw];
  const options = getQuestionOptionValues(question);
  const selected = new Set(parseMultiSelectValue(raw, options));
  return [...options.filter((value) => selected.delete(value)), ...selected];
}

function blockItemType(block: FrozenBlock): SemanticDocumentItem["type"] {
  const itemType = block.documentationItemType ?? block.questions[0]?.documentationItemType;
  return itemType === "measurement" || itemType === "listItem" || itemType === "freeText"
    ? itemType
    : "bodyText";
}

function mergeAdjacentSameTypeItems(items: SemanticDocumentItem[]): SemanticDocumentItem[] {
  const merged: SemanticDocumentItem[] = [];
  for (const item of items) {
    const previous = merged[merged.length - 1];
    if (previous && previous.type === item.type && item.type !== "heading") {
      merged[merged.length - 1] = {
        ...previous,
        text: `${previous.text.trim()} ${item.text.trim()}`,
      };
    } else {
      merged.push({ ...item });
    }
  }
  return merged;
}

const PARAGRAPH_BOUNDARY = "\u001e";

function splitParagraphItems(items: SemanticDocumentItem[]): SemanticDocumentItem[] {
  return items.flatMap((item) => item.text.split(PARAGRAPH_BOUNDARY)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => ({ ...item, text })));
}

function repeatableEntryText(
  texts: string[],
  outputFormat: VariantBlockOutput["outputFormat"],
): string {
  if (outputFormat !== "prose") return texts.join("\n");
  return texts
    .map((text) => text.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean).join(" "))
    .filter(Boolean)
    .join(" ");
}

function selectedRepeatableValues(field: RepeatableGroupFieldDef, value: string): string[] {
  if (!value.trim()) return [];
  return field.type === "multi_select"
    ? parseMultiSelectValue(value, field.options ?? [])
    : [value];
}

function repeatableOutputText(
  output: RepeatableVariantOutputText,
  entry: Record<string, unknown>,
  fields: RepeatableGroupFieldDef[],
  references: Set<string>,
  optionTexts: Record<string, Record<string, RepeatableVariantOutputText>> = {},
  consumedOptionOutputs?: Set<string>,
  activeOptionListSources = new Set<string>(),
  consumedListFields?: Set<string>,
): string | null {
  if (output.outputMode === "none") return null;
  if (output.documentationSegments) {
    let hasMissingAnswer = false;
    const locallyConsumedOptionOutputs = new Set<string>();
    const locallyConsumedListFields = new Set<string>();
    const fieldsByKey = new Map(fields.map((field) => [field.key, field]));
    const resolve = (segments: RepeatableDocumentationSegment[], hasActiveCondition = false): string => segments.map((segment) => {
      if (segment.kind === "text") return segment.text;
      if (segment.kind === "conditionalFieldList") {
        const source = (fieldId: string) => isRepeatableGroupFieldVisible(fieldId, entry, fields) ? fieldsByKey.get(fieldId) : undefined;
        const hasVisibleSource = segment.entries.some((item) => source(item.fieldId));
        const result = resolveConditionalFieldList(segment, (fieldId) => {
          const field = source(fieldId);
          const raw = entry[fieldId];
          return field && typeof raw === "string" ? selectedRepeatableValues(field, raw.trim()) : [];
        }, (fieldId) => {
          const field = source(fieldId);
          const raw = entry[fieldId];
          if (!field || typeof raw !== "string") return undefined;
          if (field.type !== "multi_select" && field.type !== "select") return formatRepeatableGroupFieldValue(field, raw);
          const options = new Map((field.options ?? []).map((option) => [getQuestionOptionValue(option), getQuestionOptionLabel(option)]));
          return formatSelectedOptionList(selectedRepeatableValues(field, raw.trim()).flatMap((value) => options.get(value) ?? []));
        }, Boolean(segment.emptyFallback && hasVisibleSource && hasActiveCondition));
        result.fields.forEach((fieldId) => locallyConsumedListFields.add(fieldId));
        result.optionKeys.forEach((key) => locallyConsumedOptionOutputs.add(key));
        return result.text;
      }
      const field = fieldsByKey.get(segment.fieldKey);
      if (!field) {
        if (segment.kind === "selectedOptionList") hasMissingAnswer = true;
        return "";
      }
      const raw = entry[segment.fieldKey];
      if (segment.kind === "selectedOptionList") {
        if (field.type !== "multi_select" || !isRepeatableGroupFieldVisible(segment.fieldKey, entry, fields) ||
          activeOptionListSources.has(segment.fieldKey)) {
          hasMissingAnswer = true;
          return "";
        }
        const selected = typeof raw === "string" ? selectedRepeatableValues(field, raw) : [];
        if (!selected.length) {
          if (segment.emptyFallback && hasActiveCondition) {
            references.add(segment.fieldKey);
            return hasActiveCondition ? segment.emptyFallback : "";
          }
          hasMissingAnswer = true;
          return "";
        }
        const fragments: string[] = [];
        const selectedOptionKeys: string[] = [];
        const nestedConsumed = new Set<string>();
        const nestedActiveSources = new Set(activeOptionListSources).add(segment.fieldKey);
        let hasInvalidFragment = false;
        const emptyFallback = () => {
          selected.forEach((value) => locallyConsumedOptionOutputs.add(JSON.stringify([segment.fieldKey, value])));
          nestedConsumed.forEach((key) => locallyConsumedOptionOutputs.add(key));
          references.add(segment.fieldKey);
          return segment.emptyFallback ?? "";
        };
        for (const optionValue of selected) {
          const optionOutput = optionTexts[segment.fieldKey]?.[optionValue];
          if (optionOutput?.outputMode === "none") continue;
          if (!optionOutput) {
            hasInvalidFragment = true;
            continue;
          }
          const fragment = repeatableOutputText(
            optionOutput,
            entry,
            fields,
            references,
            optionTexts,
            nestedConsumed,
            nestedActiveSources,
          );
          if (!fragment?.trim()) {
            hasInvalidFragment = true;
            continue;
          }
          fragments.push(fragment.trim());
          selectedOptionKeys.push(JSON.stringify([segment.fieldKey, optionValue]));
        }
        const list = formatSelectedOptionList(fragments, segment.conjunction);
        if (!list) {
          if (segment.emptyFallback) return emptyFallback();
          hasMissingAnswer = true;
          return "";
        }
        if (hasInvalidFragment) {
          hasMissingAnswer = true;
          return "";
        }
        nestedConsumed.forEach((key) => locallyConsumedOptionOutputs.add(key));
        selectedOptionKeys.forEach((key) => locallyConsumedOptionOutputs.add(key));
        references.add(segment.fieldKey);
        return `${segment.prefix ?? ""}${list}${segment.suffix ?? ""}`;
      }
      if (!isRepeatableGroupFieldVisible(segment.fieldKey, entry, fields)) return "";
      if (segment.kind === "conditional") {
        if (typeof raw !== "string" || !raw.trim()) return "";
        return selectedRepeatableValues(field, raw).includes(segment.optionValue)
          ? resolve(segment.segments, true)
          : "";
      }
      const value = formatRepeatableGroupFieldValue(field, raw);
      if (!value) {
        hasMissingAnswer = true;
        return "";
      }
      references.add(segment.fieldKey);
      return value;
    }).join("");
    const text = resolve(output.documentationSegments);
    if (hasMissingAnswer || !text.trim()) return null;
    locallyConsumedOptionOutputs.forEach((key) => consumedOptionOutputs?.add(key));
    locallyConsumedListFields.forEach((key) => consumedListFields?.add(key));
    return text;
  }
  const text = output.documentationText?.trim();
  return text || null;
}

function hasRepeatableOutputConfiguration(output: RepeatableVariantOutputText | undefined): boolean {
  return Boolean(output && (
    output.outputMode === "text" ||
    output.outputMode === "none" ||
    output.documentationText?.trim() ||
    output.documentationSegments?.length
  ));
}

function repeatableInstanceFieldText(
  field: RepeatableGroupFieldDef,
  entry: Record<string, unknown>,
  fields: RepeatableGroupFieldDef[],
  references: Set<string>,
): string | null {
  const documentationText = resolveRepeatableFieldDocumentation(field, entry, fields, references);
  if (documentationText?.trim()) return documentationText.trim();

  const value = typeof entry[field.key] === "string" ? (entry[field.key] as string).trim() : "";
  if (!value) return null;
  if (field.type === "textarea") {
    const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    return lines.length > 0 ? `${field.label}:\n${lines.join("\n")}` : null;
  }
  const formattedValue = formatRepeatableGroupFieldValue(field, value);
  return formattedValue ? `${field.label}: ${formattedValue}` : null;
}

function repeatableEntries(raw: string): Record<string, unknown>[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item))
      : [];
  } catch {
    return [];
  }
}

type RepeatableFragment = {
  fieldKey: string;
  text: string;
  output?: RepeatableVariantOutputText;
  optionValue?: string;
  references: ReadonlySet<string>;
};

type RepeatableRow = {
  item: SemanticDocumentItem;
  grouping?: { key: string; introduction: string; detail: string };
};

function groupableFieldOutput(
  output: RepeatableVariantOutputText,
  fieldKey: string,
  options?: Record<string, RepeatableVariantOutputText | undefined>,
): boolean {
  const localSegments = (segments: RepeatableDocumentationSegment[]): boolean => segments.every((segment) => {
    if (segment.kind === "text") return true;
    if (segment.kind === "conditionalFieldList") return false;
    if (segment.fieldKey !== fieldKey) return false;
    if (segment.kind === "conditional") return localSegments(segment.segments);
    if (segment.kind === "selectedOptionList") {
      return !!options && Object.values(options).every((option) => option && groupableFieldOutput(option, fieldKey));
    }
    return true;
  });
  return output.outputMode !== "none" && (!output.documentationSegments || localSegments(output.documentationSegments));
}

function repeatableRowGrouping(
  group: RepeatableGroupOutput | undefined,
  entry: Record<string, unknown>,
  fields: RepeatableGroupFieldDef[],
  fragments: RepeatableFragment[],
  outputFormat: VariantBlockOutput["outputFormat"],
): RepeatableRow["grouping"] {
  const keys = group?.groupByFieldKeys;
  if (!Array.isArray(keys) || !keys.length || new Set(keys).size !== keys.length) return undefined;
  const detail = repeatableEntryText(fragments.filter(({ fieldKey }) => !keys.includes(fieldKey)).map(({ text }) => text), outputFormat);
  if (!detail || fragments.some(({ fieldKey, references }) => keys.some((key) => key !== fieldKey && references.has(key)))) return undefined;

  const keyParts: string[][] = [];
  const introduction: string[] = [];
  const optionTexts = group?.optionTexts ?? {};
  for (const key of keys) {
    const field = fields.find(({ key: fieldKey }) => fieldKey === key);
    const raw = entry[key];
    if (!field || (field.type !== "select" && field.type !== "multi_select") ||
        typeof raw !== "string" || !isRepeatableGroupFieldVisible(key, entry, fields)) return undefined;
    const selected = new Set(selectedRepeatableValues(field, raw.trim()));
    const values = (field.options ?? []).map(getQuestionOptionValue).filter((value) => selected.has(value));
    if (!values.length || values.length !== selected.size) return undefined;
    keyParts.push(values);

    const fieldFragments = fragments.filter(({ fieldKey }) => fieldKey === key);
    if (!fieldFragments.length || (fieldFragments.every(({ optionValue }) => optionValue !== undefined) &&
      values.some((value) => !fieldFragments.some(({ optionValue }) => optionValue === value)))) return undefined;
    const selectedOutputs = Object.fromEntries(values.map((value) => [value, optionTexts[key]?.[value]]));
    const canonicalEntry = { ...entry, [key]: values.join(", ") };
    fieldFragments.sort((first, second) => values.indexOf(first.optionValue ?? "") - values.indexOf(second.optionValue ?? ""));
    for (const { output } of fieldFragments) {
      if (!output || !groupableFieldOutput(output, key, selectedOutputs)) return undefined;
      const text = repeatableOutputText(output, canonicalEntry, fields, new Set(), optionTexts);
      if (!text) return undefined;
      introduction.push(text);
    }
  }
  return { key: JSON.stringify(keyParts), introduction: repeatableEntryText(introduction, "prose"), detail };
}

function groupedRepeatableItems(rows: RepeatableRow[]): SemanticDocumentItem[] {
  const groups = new Map<string, RepeatableRow[]>();
  for (const row of rows) {
    if (!row.grouping) continue;
    const { key } = row.grouping;
    const bucket = groups.get(key) ?? [];
    bucket.push(row);
    groups.set(key, bucket);
  }
  return rows.flatMap((row): SemanticDocumentItem[] => {
    if (!row.grouping) return [row.item];
    const bucket = groups.get(row.grouping.key);
    if (!bucket || bucket.length < 2) return [row.item];
    if (bucket[0] !== row) return [];
    return [
      { type: "bodyText", text: row.grouping.introduction },
      ...bucket.map((member): SemanticDocumentItem => ({ type: "listItem", text: member.grouping!.detail })),
    ];
  });
}

export function buildPracticeOutputProjection(input: {
  answers: Record<string, string>;
  frozenBlocks: FrozenBlock[];
  outputVariantId: string;
  documentTitle?: string;
}): PracticeOutputProjection {
  const document: SemanticDocument = {
    ...(input.documentTitle ? { documentTitle: input.documentTitle } : {}),
    sections: [
      { slot: 1, items: [] },
      { slot: 2, items: [] },
      { slot: 3, items: [] },
    ],
  };
  const answers = input.answers;
  const compactTextParts: string[] = [];
  let sawNone = false;
  let sawEmpty = false;
  let sawUnconfigured = false;
  const derivedValues = computeAllDerivedValues(answers);
  const blocks = sortFrozenBlocksByLayout(input.frozenBlocks);
  const firstBlockId = blocks[0]?.id;
  let deferredFirstBlockIntroduction: string | undefined;
  const visibleBlockIds = computeVisibleBlockIds(
    blocks.flatMap((block) => block.conditionalRules),
    blocks,
    answers,
    derivedValues as Record<string, number>,
  );

  for (const block of blocks) {
    if (!visibleBlockIds.has(block.id)) continue;
    const variant = block.documentationOutputVariants?.[input.outputVariantId] as VariantBlockOutput | undefined;
    if (!variant) {
      sawUnconfigured = true;
      continue;
    }

    const visibleQuestionIds = computeVisibleQuestionIds(
      block.conditionalRules,
      block.questions.map((question) => question.id),
      answers,
      derivedValues as Record<string, number>,
      buildOptionsByQuestionId(block.questions),
    );
    const questionsById = new Map(block.questions.map((question) => [question.id, question]));
    const rootConfigured = variant.outputMode === "none" || variant.outputMode === "text" ||
      Boolean(variant.documentationText?.trim()) || Boolean(variant.documentationSegments?.length);
    const references = new Set<string>();
    const optionTexts = variant.optionTexts ?? {};
    const consumedOptionOutputs = new Set<string>();
    const consumedListFields = new Set<string>();
    const consumedListOptions = new Set<string>();
    const hasConditionalList = variant.documentationSegments?.some((segment) => segment.kind === "conditionalFieldList");
    const conditionalRootOutput = hasConditionalList
      ? outputText(variant, questionsById, answers, optionTexts, consumedListOptions, new Set(), visibleQuestionIds, consumedListFields)
      : null;

    const optionOutputs = new Map<string, Array<{ optionValue: string; output: VariantOutputText; text: string }>>();
    for (const question of block.questions) {
      const { id: questionId } = question;
      const questionOptionTexts = optionTexts[questionId];
      const raw = (answers[questionId] ?? "").trim();
      if (!questionOptionTexts || !visibleQuestionIds.has(questionId) || !raw) continue;
      for (const optionValue of selectedValues(question, raw)) {
        if (consumedListOptions.has(JSON.stringify([questionId, optionValue]))) continue;
        const output = questionOptionTexts[optionValue];
        if (!output) {
          if (!rootConfigured) sawUnconfigured = true;
          continue;
        }
        if (output.outputMode === "none") {
          sawNone = true;
          continue;
        }
        if (output.outputMode !== "text" && !output.documentationText?.trim() && !output.documentationSegments?.length) {
          sawUnconfigured = true;
          continue;
        }
        const text = outputText(output, questionsById, answers, optionTexts, consumedOptionOutputs, new Set(), visibleQuestionIds);
        if (!text) {
          sawEmpty = true;
          continue;
        }
        const outputs = optionOutputs.get(questionId) ?? [];
        outputs.push({ optionValue, output, text });
        optionOutputs.set(questionId, outputs);
      }
    }

    const fieldOutputs = new Map<string, { output: VariantOutputText; text: string }>();
    for (const { id: questionId } of block.questions) {
      if (consumedListFields.has(questionId)) continue;
      const output = variant.fieldTexts?.[questionId];
      if (!output || !visibleQuestionIds.has(questionId) ||
        (!(answers[questionId] ?? "").trim() && !hasConfiguredListFallback(output.documentationSegments))) continue;
      if (output.outputMode === "none") {
        sawNone = true;
        continue;
      }
      const text = outputText(output, questionsById, answers, optionTexts, consumedOptionOutputs, new Set(), visibleQuestionIds);
      if (text) fieldOutputs.set(questionId, { output, text });
      else if (output.outputMode === "text" || output.documentationText?.trim() || output.documentationSegments?.length) sawEmpty = true;
      else sawUnconfigured = true;
    }

    for (const [questionId, { output }] of fieldOutputs) {
      collectReferences(output.documentationSegments, answers, questionsById, references, questionId);
    }

    const repeatableItems: SemanticDocumentItem[] = [];
    for (const question of block.questions.filter((candidate) => candidate.type === "repeatable_group")) {
      const raw = (answers[question.id] ?? "").trim();
      if (!raw) continue;
      const entries = repeatableEntries(raw);
      const fields = question.groupSchema ?? [];
      const group = variant.repeatableGroups?.[question.id] ?? variant.repeatableGroups?.__primary;
      const rows: RepeatableRow[] = [];
      for (const storedEntry of entries) {
        const entry = { ...storedEntry };
        for (const field of fields) {
          const value = entry[field.key];
          if (field.type === "multi_select" && typeof value === "string" && value.trim()) {
            entry[field.key] = selectedValues({ type: "multi_select", options: field.options }, value).join(", ");
          }
        }
        const fragments: RepeatableFragment[] = [];
        const appendRow = () => {
          if (!fragments.length) return;
          rows.push({
            item: {
              type: group?.itemType ?? blockItemType(block),
              text: repeatableEntryText(fragments.map(({ text }) => text), variant.outputFormat),
            },
            grouping: repeatableRowGrouping(group, entry, fields, fragments, variant.outputFormat),
          });
        };
        const rowReferences = new Set<string>();
        const rowOptionTexts = group?.optionTexts ?? {};
        const consumedOptionOutputs = new Set<string>();
        const consumedListFields = new Set<string>();
        const listOwners = new Set<string>();
        const fieldOutputs = new Map<string, RepeatableVariantOutputText | undefined>();
        const configuredOptions = new Map<string, Set<string>>();

        for (const field of fields) {
          if (!isRepeatableGroupFieldVisible(field.key, entry, fields)) continue;
          const value = typeof entry[field.key] === "string" ? (entry[field.key] as string).trim() : "";
          const fieldOutput = group?.fieldTexts?.[field.key];
          if (!value && !hasConfiguredListFallback(fieldOutput?.documentationSegments)) continue;
          const references = new Set<string>();
          if (fieldOutput && fieldOutput.outputMode !== "none") {
            const listFields = new Set<string>();
            repeatableOutputText(fieldOutput, entry, fields, references, rowOptionTexts, consumedOptionOutputs, new Set(), listFields);
            if (listFields.size) listOwners.add(field.key);
            listFields.forEach((key) => consumedListFields.add(key));
          }
          for (const optionValue of selectedRepeatableValues(field, value)) {
            const optionOutput = rowOptionTexts[field.key]?.[optionValue];
            if (optionOutput && optionOutput.outputMode !== "none") {
              repeatableOutputText(optionOutput, entry, fields, references, rowOptionTexts, consumedOptionOutputs);
            }
          }
        }

        if (group?.inheritInstanceTexts === true) {
          const fieldItems = new Map<string, RepeatableFragment[]>();

          for (const field of fields) {
            const consumedByList = consumedListFields.has(field.key) && !listOwners.has(field.key);
            if (!isRepeatableGroupFieldVisible(field.key, entry, fields)) continue;
            const value = typeof entry[field.key] === "string" ? (entry[field.key] as string).trim() : "";
            const fieldOutput = consumedByList ? undefined : group.fieldTexts?.[field.key];
            if (!value && !hasConfiguredListFallback(fieldOutput?.documentationSegments)) continue;
            if (hasRepeatableOutputConfiguration(fieldOutput)) {
              const references = new Set<string>();
              const text = fieldOutput?.outputMode === "none"
                ? null
                : repeatableOutputText(fieldOutput!, entry, fields, references, rowOptionTexts, consumedOptionOutputs);
              fieldItems.set(field.key, text ? [{ fieldKey: field.key, text, references, output: fieldOutput }] : []);
              if (!text && fieldOutput?.outputMode !== "none") sawEmpty = true;
              continue;
            }

            const selected = selectedRepeatableValues(field, value);
            const optionOutputs = rowOptionTexts[field.key] ?? {};
            const hasSelectedOptionOutput = selected.some((optionValue) =>
              hasRepeatableOutputConfiguration(optionOutputs[optionValue]));
            if (hasSelectedOptionOutput) {
              const items: RepeatableFragment[] = [];
              const fallbackOptions: string[] = [];
              for (const optionValue of selected) {
                if (consumedOptionOutputs.has(JSON.stringify([field.key, optionValue]))) continue;
                const optionOutput = optionOutputs[optionValue];
                if (!hasRepeatableOutputConfiguration(optionOutput)) {
                  fallbackOptions.push(optionValue);
                  continue;
                }
                if (optionOutput?.outputMode === "none") continue;
                const references = new Set<string>();
                const text = repeatableOutputText(optionOutput!, entry, fields, references, rowOptionTexts, consumedOptionOutputs);
                if (text) items.push({ fieldKey: field.key, text, references, output: optionOutput, optionValue });
                else sawEmpty = true;
              }
              if (!consumedByList && fallbackOptions.length > 0) {
                const fallbackValue = field.type === "multi_select"
                  ? fallbackOptions.join(", ")
                  : fallbackOptions[0]!;
                const fallbackEntry = { ...entry, [field.key]: fallbackValue };
                const references = new Set<string>();
                const text = repeatableInstanceFieldText(field, fallbackEntry, fields, references);
                if (text) items.push({ fieldKey: field.key, text, references });
                else sawEmpty = true;
              }
              fieldItems.set(field.key, items);
              continue;
            }

            if (consumedByList) continue;
            const references = new Set<string>();
            const text = repeatableInstanceFieldText(field, entry, fields, references);
            fieldItems.set(field.key, text ? [{ fieldKey: field.key, text, references }] : []);
          }

          for (const [sourceField, items] of fieldItems) {
            for (const item of items) {
              for (const referencedField of item.references) {
                if (referencedField !== sourceField) rowReferences.add(referencedField);
              }
            }
          }
          for (const [fieldKey, items] of fieldItems) {
            for (const item of items) {
              if (!rowReferences.has(fieldKey)) fragments.push(item);
            }
          }
          appendRow();
          continue;
        }

        for (const field of fields) {
          const consumedByList = consumedListFields.has(field.key) && !listOwners.has(field.key);
          if (!isRepeatableGroupFieldVisible(field.key, entry, fields)) continue;
          const value = typeof entry[field.key] === "string" ? (entry[field.key] as string).trim() : "";
          if (!value) continue;

          const fieldOutput = consumedByList ? undefined : group?.fieldTexts?.[field.key];
          fieldOutputs.set(field.key, fieldOutput);
          if (fieldOutput?.outputMode === "none") {
            sawNone = true;
            configuredOptions.set(field.key, new Set(["*"]));
          } else if (fieldOutput) {
            if (fieldOutput.outputMode === "text" || fieldOutput.documentationText?.trim() || fieldOutput.documentationSegments?.length) {
              const localReferences = new Set<string>();
              const text = repeatableOutputText(fieldOutput, entry, fields, localReferences, rowOptionTexts, consumedOptionOutputs);
              if (text) {
                fragments.push({ fieldKey: field.key, text, references: localReferences, output: fieldOutput });
                localReferences.forEach((key) => rowReferences.add(key));
              } else {
                sawEmpty = true;
              }
              configuredOptions.set(field.key, new Set(["*"]));
            } else {
              sawUnconfigured = true;
            }
          }

          const selected = selectedRepeatableValues(field, value);
          const optionTexts = rowOptionTexts[field.key];
          const optionKeys = new Set<string>();
          for (const optionValue of selected) {
            if (consumedOptionOutputs.has(JSON.stringify([field.key, optionValue]))) {
              optionKeys.add(optionValue);
              continue;
            }
            const optionOutput = optionTexts?.[optionValue];
            if (!optionOutput) continue;
            if (optionOutput.outputMode === "none") {
              sawNone = true;
              optionKeys.add(optionValue);
              continue;
            }
            if (optionOutput.outputMode !== "text" && !optionOutput.documentationText?.trim() && !optionOutput.documentationSegments?.length) {
              sawUnconfigured = true;
              continue;
            }
            const localReferences = new Set<string>();
            const text = repeatableOutputText(optionOutput, entry, fields, localReferences, rowOptionTexts, consumedOptionOutputs);
            if (text) {
              fragments.push({ fieldKey: field.key, text, references: localReferences, output: optionOutput, optionValue });
              localReferences.forEach((key) => rowReferences.add(key));
            } else {
              sawEmpty = true;
            }
            optionKeys.add(optionValue);
          }
          configuredOptions.set(field.key, optionKeys);
        }

        for (const field of fields) {
          if (consumedListFields.has(field.key) && !listOwners.has(field.key)) continue;
          if (!isRepeatableGroupFieldVisible(field.key, entry, fields)) continue;
          const value = typeof entry[field.key] === "string" ? (entry[field.key] as string).trim() : "";
          if (!value || rowReferences.has(field.key)) continue;
          const fieldOutput = fieldOutputs.get(field.key);
          const fieldOutputCoversValue = Boolean(
            fieldOutput &&
            (fieldOutput.outputMode === "none" || fieldOutput.outputMode === "text" ||
              fieldOutput.documentationText?.trim() || fieldOutput.documentationSegments?.length),
          );
          if (fieldOutputCoversValue) continue;

          const optionValues = field.type === "select" || field.type === "multi_select"
            ? selectedRepeatableValues(field, value)
            : field.type === "yes_no"
              ? ["ja", "nein"]
              : field.type === "checkbox"
                ? ["ja"]
                : [];
          const selected = selectedRepeatableValues(field, value);
          const covered = configuredOptions.get(field.key) ?? new Set<string>();
          if (optionValues.length > 0) {
            const relevantValues = selected.length > 0 ? selected : optionValues;
            if (relevantValues.some((optionValue) => !covered.has("*") && !covered.has(optionValue))) {
              sawUnconfigured = true;
            }
          } else {
            sawUnconfigured = true;
          }
        }

        appendRow();
      }
      repeatableItems.push(...groupedRepeatableItems(rows));
    }

    const itemType = blockItemType(block);
    const items: SemanticDocumentItem[] = [];
    if (variant.outputMode === "none") sawNone = true;
    else if (variant.outputMode === "text" || variant.documentationText?.trim() || variant.documentationSegments?.length) {
      if (!(hasConditionalList ? conditionalRootOutput : outputText(variant, questionsById, answers))) sawEmpty = true;
    }
    const rootOutput = hasConditionalList ? conditionalRootOutput :
      outputText(variant, questionsById, answers, optionTexts, consumedOptionOutputs, new Set(), visibleQuestionIds);
    if (rootOutput) {
      items.push({ type: itemType, text: rootOutput });
      collectReferences(variant.documentationSegments, answers, questionsById, references);
    }
    if (optionOutputs.size > 0 && variant.sharedDocumentationText?.trim()) {
      items.push({ type: "bodyText", text: variant.sharedDocumentationText.trim() });
    }
    const visibleOptionOutputs = new Map<string, string[]>();
    for (const [questionId, outputs] of optionOutputs) {
      const texts: string[] = [];
      for (const { optionValue, output, text } of outputs) {
        if (consumedOptionOutputs.has(JSON.stringify([questionId, optionValue]))) continue;
        collectReferences(output.documentationSegments, answers, questionsById, references);
        texts.push(text);
      }
      visibleOptionOutputs.set(questionId, texts);
    }
    for (const { id: questionId } of block.questions) {
      for (const text of visibleOptionOutputs.get(questionId) ?? []) items.push({ type: itemType, text });
      const field = fieldOutputs.get(questionId);
      if (field && !references.has(questionId)) items.push({ type: itemType, text: field.text });
    }

    const blockItems = variant.outputFormat === "prose"
      ? mergeAdjacentSameTypeItems(items)
      : items;
    const outputItems = splitParagraphItems([...blockItems, ...repeatableItems]);
    if (outputItems.length === 0) {
      if (block.id === firstBlockId && variant.introductionText?.trim()) {
        deferredFirstBlockIntroduction = variant.introductionText.trim();
      }
      continue;
    }

    const itemsWithIntroduction = variant.introductionText?.trim()
      ? [{ type: "bodyText" as const, text: variant.introductionText.trim() }, ...outputItems]
      : outputItems;
    const sectionIndex = block.section === 2 ? 1 : block.section === 3 ? 2 : 0;
    if (deferredFirstBlockIntroduction) {
      compactTextParts.push(deferredFirstBlockIntroduction);
      document.sections[sectionIndex].items.push({
        type: "bodyText",
        text: deferredFirstBlockIntroduction,
      });
      deferredFirstBlockIntroduction = undefined;
    }
    compactTextParts.push(...itemsWithIntroduction.map((item) => item.text));
    document.sections[sectionIndex].items.push({
      type: "heading",
      text: block.label,
      headingLevel: block.structuredHeadingLevel ?? 1,
      headingVisibility: block.structuredHeadingVisibility ?? "visible",
    }, ...itemsWithIntroduction);
  }

  const noteText = document.sections.flatMap((section) => section.items.map((item) => item.text)).join("\n");
  const compactText = compactTextParts.join("\n");
  const outputStatus = compactText.trim()
    ? "text"
    : sawEmpty
      ? "empty"
      : sawUnconfigured
        ? "unconfigured"
        : sawNone
          ? "none"
          : "unconfigured";
  return { noteText, compactText, outputStatus, semanticDocument: document };
}