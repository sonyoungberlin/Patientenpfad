/**
 * Gemeinsame Formatierungs-Hilfsfunktionen für die praxisseitige Ausgabe
 * von Fragebogen-Antworten.
 *
 * Werden von drei Ausgabepfaden genutzt:
 *   - buildMedicalRecordNote (Krankenblatt-Plaintext)
 *   - PDF-Route (pdf-lib)
 *   - QuestionnaireCard (React Server Component)
 *
 * Keine Seiteneffekte, keine Imports aus Next.js / React.
 */

import { QUESTION_CATALOG } from "./blockCatalog";
import type { QuestionDefinition, RepeatableGroupFieldDef } from "./blockCatalog";
import type { DocumentationSegment, QuestionOptionDefinition } from "./blockCatalog";
import type { DerivedValues } from "./derivedValues";
import type { QuestionnaireAttentionHint } from "./attentionHints";
import { parseMultiSelectValue } from "./multiSelect";
import {
  getQuestionOptionValues,
  resolveQuestionOptionDocumentation,
  resolveQuestionOptionLabel,
  resolveRepeatableQuestionOptionLabel,
} from "./questionOptions";

// ---------------------------------------------------------------------------
// yes_no-Normalisierung
// ---------------------------------------------------------------------------

/**
 * Normalisiert die gespeicherten Rohwerte "ja"/"nein" für die Praxisanzeige.
 * Andere Werte werden unverändert zurückgegeben.
 */
export function formatYesNoValue(raw: string): string {
  if (raw === "ja") return "Ja";
  if (raw === "nein") return "Nein";
  return raw;
}

/**
 * Gibt den Anzeigewert einer Frage zurück.
 * yes_no-Typen werden kapitalisiert, andere unverändert ausgegeben.
 * Gibt einen leeren String zurück, wenn rawValue leer ist.
 */
export function formatQuestionValue(
  question: Pick<QuestionDefinition, "type" | "unit" | "unitSeparator"> | undefined,
  rawValue: string,
  includeUnit = false,
): string {
  if (!rawValue || rawValue.trim() === "") return "";
  if (question?.type === "yes_no") return formatYesNoValue(rawValue);
  if (includeUnit && question?.type === "number" && question.unit) {
    return `${rawValue}${question.unitSeparator ?? " "}${question.unit}`;
  }
  return rawValue;
}

export type ResolvedQuestionDocumentation = {
  documentationTexts: string[];
  fallbackValue?: string;
};

export type ClinicalStatusSummary = {
  text: string;
  questionIds: string[];
};

export function buildClinicalStatusSummary(
  questions: readonly QuestionDefinition[],
  answers: Record<string, string>,
): ClinicalStatusSummary | null {
  const unremarkable: string[] = [];
  const remarkable: string[] = [];
  const questionIds: string[] = [];

  for (const question of questions) {
    const value = answers[question.id];
    if (value !== "unauffällig" && value !== "auffällig") continue;

    questionIds.push(question.id);
    if (value === "unauffällig") unremarkable.push(question.text);
    else remarkable.push(question.text);
  }

  if (questionIds.length === 0) return null;

  const lines: string[] = [];
  if (unremarkable.length > 0) {
    lines.push(`Unauffällig: ${unremarkable.join(", ")}.`);
  }
  if (remarkable.length > 0) {
    lines.push(`Auffällig: ${remarkable.join(", ")}.`);
  }

  return { text: lines.join(" "), questionIds };
}

export function joinMedicalStatementSentences(sentences: readonly string[]): string {
  return sentences.filter((sentence) => sentence.trim() !== "").join(" ");
}

export function resolveQuestionDocumentation(
  question: QuestionDefinition | undefined,
  rawValue: string,
  options: { includeUnit?: boolean } = {},
): ResolvedQuestionDocumentation {
  if (!question?.options?.length) {
    const fallbackValue = question?.type === "yes_no"
        ? formatYesNoValue(resolveQuestionOptionLabel(question, rawValue))
        : formatQuestionValue(question, rawValue, options.includeUnit);
    return {
      documentationTexts: [],
      fallbackValue,
    };
  }

  const selectedValues = question.type === "multi_select"
    ? parseMultiSelectValue(rawValue, getQuestionOptionValues(question))
    : [rawValue];
  const documentationTexts: string[] = [];
  const fallbackLabels: string[] = [];

  for (const selectedValue of selectedValues) {
    const documentationText = resolveQuestionOptionDocumentation(question, selectedValue);
    if (documentationText) documentationTexts.push(documentationText);
    else fallbackLabels.push(resolveQuestionOptionLabel(question, selectedValue));
  }

  if (selectedValues.length > 0 && question.type === "multi_select" && question.sharedDocumentationText) {
    documentationTexts.unshift(question.sharedDocumentationText);
  }

  return {
    documentationTexts,
    ...(fallbackLabels.length > 0 ? { fallbackValue: fallbackLabels.join(", ") } : {}),
  };
}

export function formatDocumentationSegmentAnswer(
  question: Pick<QuestionDefinition, "type" | "unit" | "unitSeparator" | "options">,
  rawValue: string,
): string {
  if (question.type === "select") {
    return resolveQuestionOptionLabel(question, rawValue);
  }
  if (question.type === "multi_select") {
    return parseMultiSelectValue(rawValue, getQuestionOptionValues(question))
      .map((value) => resolveQuestionOptionLabel(question, value))
      .join(", ");
  }
  if (question.type === "yes_no" && question.options?.length) {
    return resolveQuestionOptionLabel(question, rawValue);
  }
  if (question.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
    const [year, month, day] = rawValue.split("-");
    return `${day}.${month}.${year}`;
  }
  if (question.type === "month" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(rawValue)) {
    const [year, month] = rawValue.split("-");
    return `${month}/${year}`;
  }
  return formatQuestionValue(question, rawValue, true);
}

function selectedOption(
  question: QuestionDefinition,
  rawValue: string,
): QuestionOptionDefinition | undefined {
  return question.options?.find((option) =>
    (typeof option === "string" ? option : option.value) === rawValue,
  );
}

function selectedOptions(
  question: QuestionDefinition,
  rawValue: string,
): QuestionOptionDefinition[] {
  if (question.type !== "multi_select") {
    const option = selectedOption(question, rawValue);
    return option === undefined ? [] : [option];
  }
  const selectedValues = parseMultiSelectValue(rawValue, getQuestionOptionValues(question));
  return selectedValues.flatMap((value) => {
    const option = selectedOption(question, value);
    return option === undefined ? [] : [option];
  });
}

export function getStructuredDocumentationQuestionIds(
  question: QuestionDefinition,
  rawValue: string,
): Set<string> {
  const questionIds = new Set<string>();
  const collect = (segments: DocumentationSegment[]) => {
    for (const segment of segments) {
      if (segment.kind === "answerRef") questionIds.add(segment.questionId);
      if (segment.kind === "conditional") {
        questionIds.add(segment.questionId);
        collect(segment.segments);
      }
    }
  };
  const collectQuestionSegments = question.documentationSegments;
  if (collectQuestionSegments) collect(collectQuestionSegments);
  for (const option of selectedOptions(question, rawValue)) {
    if (typeof option !== "string" && option.documentationSegments) collect(option.documentationSegments);
  }
  return questionIds;
}

export function resolveStructuredQuestionDocumentation(
  question: QuestionDefinition,
  rawValue: string,
  answers: Record<string, string>,
  questionsById: ReadonlyMap<string, QuestionDefinition>,
): string | null {
  const resolveSegments = (segments: DocumentationSegment[]): string | null => {
    let hasMissingReference = false;
    const text = segments.map((segment) => {
    if (segment.kind === "text") return segment.text;
    if (segment.kind === "conditionalFieldList") return "";
    if (segment.kind === "conditional") {
      if (answers[segment.questionId] !== segment.optionValue) return "";
      const resolved = resolveSegments(segment.segments);
      if (resolved === null) hasMissingReference = true;
      return resolved ?? "";
    }
    const referencedQuestion = questionsById.get(segment.questionId);
    const referencedValue = (answers[segment.questionId] ?? "").trim();
    if (!referencedQuestion || referencedValue === "") {
      hasMissingReference = true;
      return "";
    }
    return formatDocumentationSegmentAnswer(referencedQuestion, referencedValue);
  }).join("");
    return hasMissingReference ? null : text;
  };
  if (question.documentationSegments && rawValue.trim() !== "") {
    const resolved = resolveSegments(question.documentationSegments);
    return resolved === null || resolved.trim() === "" ? "" : resolved;
  }
  const options = selectedOptions(question, rawValue);
  const hasStructuredOption = options.some((option) =>
    typeof option !== "string" && option.documentationSegments !== undefined,
  );
  if (!hasStructuredOption) return null;
  const resolvedOptions = options
    .flatMap((option) => {
      if (typeof option === "string") return [];
      if (option.documentationSegments) {
        const resolved = resolveSegments(option.documentationSegments);
        return resolved === null ? [] : [resolved];
      }
      return option.documentationText ? [option.documentationText] : [];
    })
    .filter((text) => text !== "");
  return resolvedOptions.join(" ");
}

// ---------------------------------------------------------------------------
// Repeatable-Group-Einträge
// ---------------------------------------------------------------------------

export type RepGroupField = {
  label: string;
  value: string;
  /** Originaltyp des Felds (für Textarea-Zeilenumbrüche o. ä.) */
  fieldType?: string;
  documentationText?: string;
};

export function resolveRepeatableFieldDocumentation(
  field: NonNullable<QuestionDefinition["groupSchema"]>[number],
  entry: Record<string, unknown>,
  fields: NonNullable<QuestionDefinition["groupSchema"]> = [field],
  referencedFieldKeys?: Set<string>,
): string | undefined {
  if (!isRepeatableGroupFieldVisible(field.key, entry, fields)) return undefined;
  let hasMissingAnswer = false;
  const resolvedFieldKeys = new Set<string>();
  const resolve = (segments: NonNullable<typeof field.documentationSegments>): string => segments.map((segment) => {
    if (segment.kind === "text") return segment.text;
    if (segment.kind === "conditionalFieldList") return "";
    if (segment.kind === "conditional") {
      if (!isRepeatableGroupFieldVisible(segment.fieldKey, entry, fields)) return "";
      return entry[segment.fieldKey] === segment.optionValue ? resolve(segment.segments) : "";
    }
    if (!isRepeatableGroupFieldVisible(segment.fieldKey, entry, fields)) {
      hasMissingAnswer = true;
      return "";
    }
    const value = entry[segment.fieldKey];
    if (typeof value !== "string" || !value.trim()) {
      hasMissingAnswer = true;
      return "";
    }
    resolvedFieldKeys.add(segment.fieldKey);
    const referencedField = fields.find((candidate) => candidate.key === segment.fieldKey) ?? field;
    const trimmedValue = value.trim();
    if (referencedField.type === "select") {
      return resolveRepeatableQuestionOptionLabel({ options: referencedField.options }, trimmedValue);
    }
    if (referencedField.type === "multi_select") {
      return parseMultiSelectValue(trimmedValue, referencedField.options ?? [])
        .map((selectedValue) => resolveRepeatableQuestionOptionLabel({ options: referencedField.options }, selectedValue))
        .join(", ");
    }
    if (referencedField.type === "date" || referencedField.type === "month") {
      return formatDocumentationSegmentAnswer({ type: referencedField.type }, trimmedValue);
    }
    return trimmedValue;
  }).join("");
  if (field.documentationSegments) {
    const text = resolve(field.documentationSegments);
    if (!text || hasMissingAnswer) return undefined;
    resolvedFieldKeys.forEach((key) => referencedFieldKeys?.add(key));
    return text;
  }
  return field.documentationText || undefined;
}

export function isRepeatableGroupFieldVisible(
  fieldKey: string,
  entry: Record<string, unknown>,
  fields: RepeatableGroupFieldDef[],
): boolean {
  const fieldsByKey = new Map(fields.map((field) => [field.key, field]));
  const visibilityCache = new Map<string, boolean>();
  const resolveVisibility = (key: string, resolving: Set<string>): boolean => {
    const cached = visibilityCache.get(key);
    if (cached !== undefined) return cached;
    const field = fieldsByKey.get(key);
    if (!field || resolving.has(key)) return false;
    if (!field.conditionalOn) {
      visibilityCache.set(key, true);
      return true;
    }
    const nextResolving = new Set(resolving).add(key);
    if (!resolveVisibility(field.conditionalOn, nextResolving)) {
      visibilityCache.set(key, false);
      return false;
    }
    const controllingField = fieldsByKey.get(field.conditionalOn);
    const raw = entry[field.conditionalOn];
    if (!controllingField || typeof raw !== "string") {
      visibilityCache.set(key, false);
      return false;
    }
    const selected = controllingField.type === "multi_select"
      ? parseMultiSelectValue(raw, controllingField.options ?? [])
      : [raw];
    const conditions = field.conditionalValues ??
      (field.conditionalValue !== undefined ? [field.conditionalValue] : []);
    const visible = conditions.some((condition) => selected.includes(condition));
    visibilityCache.set(key, visible);
    return visible;
  };
  return resolveVisibility(fieldKey, new Set());
}

export function formatRepeatableGroupFieldValue(
  field: RepeatableGroupFieldDef,
  rawValue: unknown,
): string | undefined {
  if (typeof rawValue !== "string" || rawValue.trim() === "") return undefined;
  const value = rawValue.trim();
  if (field.type === "yes_no") return formatYesNoValue(value);
  if (field.type === "select") return resolveRepeatableQuestionOptionLabel({ options: field.options }, value);
  if (field.type === "multi_select") {
    return parseMultiSelectValue(value, field.options ?? [])
      .map((selected) => resolveRepeatableQuestionOptionLabel({ options: field.options }, selected))
      .join(", ");
  }
  if (field.type === "date" || field.type === "month") {
    return formatDocumentationSegmentAnswer({ type: field.type }, value);
  }
  return field.type === "checkbox" && value === "ja" ? "Ja" : value;
}

export type RepGroupEntry = {
  /** 1-basierter Index. */
  index: number;
  /** Optionale fachliche Überschrift für spezialisierte Darstellungen. */
  title?: string;
  fields: RepGroupField[];
};

/**
 * Parst eine repeatable_group-JSON-Antwort in strukturierte Einträge.
 *
 * Verwendet das groupSchema der übergebenen (ggf. eingefrorenen) QuestionDefinition,
 * respektiert bedingte Sichtbarkeit innerhalb des Eintrags
 * (conditionalOn / conditionalValue / conditionalValues) und überspringt
 * leere Felder.
 *
 * @param jsonValue  - Rohwert aus den answers (JSON-String)
 * @param questionId - Fallback-Lookup in QUESTION_CATALOG, wenn questionDef fehlt
 * @param questionDef - Optionale eingefrorene QuestionDefinition
 */
export function parseRepeatableGroupEntries(
  jsonValue: string,
  questionId: string,
  questionDef?: QuestionDefinition,
): RepGroupEntry[] {
  const def = questionDef ?? QUESTION_CATALOG[questionId];
  const schema = def?.groupSchema;
  if (!schema || schema.length === 0) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonValue);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed) || parsed.length === 0) return [];

  const result: RepGroupEntry[] = [];

  parsed.forEach((item, idx) => {
    if (typeof item !== "object" || item === null) return;
    const entry = item as Record<string, unknown>;
    const fields: RepGroupField[] = [];

    for (const field of schema) {
      if (def.presentation === "vaccination_matrix" && (field.key === "vaccination_id" || field.key === "custom_label")) {
        continue;
      }
      // Bedingte Sichtbarkeit innerhalb des Eintrags prüfen
      if (field.conditionalOn) {
        const cv = (entry[field.conditionalOn] as string) ?? "";
        const hidden = field.conditionalValues
          ? !field.conditionalValues.includes(cv)
          : cv !== field.conditionalValue;
        if (hidden) continue;
      }

      const val = entry[field.key];
      if (typeof val !== "string" || val.trim() === "") continue;

      let display = val.trim();

      if (field.type === "yes_no") {
        display = formatYesNoValue(display);
      } else if (field.type === "select") {
        display = resolveRepeatableQuestionOptionLabel({ options: field.options }, display);
      } else if (field.type === "multi_select") {
        display = parseMultiSelectValue(display, field.options ?? [])
          .map((value) => resolveRepeatableQuestionOptionLabel({ options: field.options }, value))
          .join(", ");
      } else if (field.type === "date" || field.type === "month") {
        display = formatDocumentationSegmentAnswer({ type: field.type }, display);
      } else if (field.type === "checkbox") {
        // Nicht angekreuzt (leer) → überspringen; angekreuzt ("ja") → "Ja"
        if (display === "") continue;
        if (display === "ja") display = "Ja";
      }

      fields.push({ label: field.label, value: display, fieldType: field.type, documentationText: resolveRepeatableFieldDocumentation(field, entry, schema) });
    }

    if (fields.length > 0) {
      const title = def.presentation === "vaccination_matrix"
        ? entry.vaccination_id === "other"
          ? typeof entry.custom_label === "string" ? entry.custom_label : "Weitere Impfung"
          : def.vaccinationItems?.find((vaccination) => vaccination.id === entry.vaccination_id)?.label
        : undefined;
      result.push({ index: idx + 1, ...(title ? { title } : {}), fields });
    }
  });

  return result;
}

// ---------------------------------------------------------------------------
// FACHAERZTE-Sonderfall
// ---------------------------------------------------------------------------

const FACHAERZTE_DISPLAY_FIELDS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "erkrankung", label: "Erkrankung / Grund" },
  { key: "bereich", label: "Facharztbereich" },
  { key: "name", label: "Name Facharzt/Praxis" },
  { key: "adresse", label: "Adresse" },
];

/**
 * Parst das FACHAERZTE-Feld (type="textarea" im Katalog, speichert aber JSON).
 */
export function parseFacharztEntries(jsonValue: string): RepGroupEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonValue);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed) || parsed.length === 0) return [];

  const result: RepGroupEntry[] = [];

  parsed.forEach((item, idx) => {
    if (typeof item !== "object" || item === null) return;
    const entry = item as Record<string, unknown>;
    const fields: RepGroupField[] = [];

    for (const { key, label } of FACHAERZTE_DISPLAY_FIELDS) {
      const val = entry[key];
      if (typeof val !== "string" || val.trim() === "") continue;
      fields.push({ label, value: val.trim() });
    }

    if (fields.length > 0) {
      result.push({ index: idx + 1, fields });
    }
  });

  return result;
}

// ---------------------------------------------------------------------------
// Berechnete Werte
// ---------------------------------------------------------------------------

function formatDeGerman(value: number, decimals: number): string {
  return value.toFixed(decimals).replace(".", ",");
}

function formatPackYears(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded)
    ? String(Math.round(rounded))
    : formatDeGerman(rounded, 1);
}

/**
 * Erzeugt formatierte Zeilen für den „Berechnete Werte"-Abschnitt.
 *
 * Nur Werte, die tatsächlich berechnet wurden, erscheinen in der Ausgabe.
 * SMOKING_DURATION_YEARS und SMOKING_STOPPED_YEARS_AGO werden NICHT angezeigt
 * (interne Hilfswerte).
 */
export function buildDerivedValueLines(dv: DerivedValues): string[] {
  const lines: string[] = [];
  if (dv.AGE !== undefined) {
    lines.push(`Alter: ${Math.round(dv.AGE)} Jahre`);
  }
  if (dv.BMI !== undefined) {
    lines.push(`BMI: ${formatDeGerman(dv.BMI, 1)} kg/m²`);
  }
  if (dv.PACK_YEARS !== undefined) {
    lines.push(`Pack-Years: ${formatPackYears(dv.PACK_YEARS)}`);
  }
  return lines;
}

export function buildAttentionHintLines(
  hints: QuestionnaireAttentionHint[],
): string[] {
  return hints.map((hint) => hint.label);
}
