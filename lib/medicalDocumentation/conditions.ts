import { parseMultiSelectValue } from "@/lib/questionnaire/multiSelect";
import type {
  MedicalAnswers,
  MedicalCondition,
  MedicalField,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function numericValue(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "" || !/^-?(?:\d+\.?\d*|\.\d+)$/.test(raw.trim())) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function evaluateMedicalCondition(
  condition: MedicalCondition,
  answers: MedicalAnswers,
  fieldIsVisible: (fieldId: string) => boolean,
  fieldsById: ReadonlyMap<string, MedicalField>,
): boolean {
  const evaluate = (entry: MedicalCondition): boolean | undefined => {
    if ("all" in entry) {
      const results = entry.all.map(evaluate);
      if (results.includes(false)) return false;
      return results.includes(undefined) ? undefined : true;
    }
    if ("any" in entry) {
      const results = entry.any.map(evaluate);
      if (results.includes(true)) return true;
      return results.includes(undefined) ? undefined : false;
    }
    if ("not" in entry) {
      const result = evaluate(entry.not);
      return result === undefined ? undefined : !result;
    }

    if (!fieldIsVisible(entry.fieldId)) return undefined;
    const raw = answers[entry.fieldId];
    const answered = raw !== undefined && raw.trim() !== "";
    const field = fieldsById.get(entry.fieldId);
    if (
      answered &&
      field?.type === "finding_state" &&
      !medicalFieldOptionValues(field).includes(raw)
    ) {
      return undefined;
    }

    switch (entry.operator) {
      case "isAnswered":
        return answered;
      case "isEmpty":
        return !answered;
      case "equals":
        return answered && raw === String(entry.value);
      case "notEquals":
        return answered && raw !== String(entry.value);
      case "contains":
        if (!answered || typeof entry.value !== "string") return false;
        return parseMultiSelectValue(
          raw,
          field && "options" in field ? field.options?.map(({ id }) => id) ?? [] : [],
        ).includes(entry.value);
      case "greaterThan":
      case "greaterThanOrEqual":
      case "lessThan":
      case "lessThanOrEqual": {
        if (!answered || field?.type !== "number" || typeof entry.value !== "number") return false;
        const actual = numericValue(raw);
        if (actual === undefined) return false;
        if (entry.operator === "greaterThan") return actual > entry.value;
        if (entry.operator === "greaterThanOrEqual") return actual >= entry.value;
        if (entry.operator === "lessThan") return actual < entry.value;
        return actual <= entry.value;
      }
    }
  };
  return evaluate(condition) === true;
}

export function computeVisibleMedicalFieldIds(
  fields: readonly MedicalField[],
  answers: MedicalAnswers,
): Set<string> {
  const fieldsById = new Map<string, MedicalField>();
  const collect = (field: MedicalField) => {
    fieldsById.set(field.id, field);
    if (field.type === "repeatable_group") field.fields.forEach(collect);
  };
  fields.forEach(collect);

  const visibility = new Map<string, boolean>();
  const visiting = new Set<string>();
  const isVisible = (fieldId: string): boolean => {
    const cached = visibility.get(fieldId);
    if (cached !== undefined) return cached;
    const field = fieldsById.get(fieldId);
    if (!field || visiting.has(fieldId)) return false;
    visiting.add(fieldId);
    const visible = !field.visibleWhen || evaluateMedicalCondition(
      field.visibleWhen,
      answers,
      isVisible,
      fieldsById,
    );
    visiting.delete(fieldId);
    visibility.set(fieldId, visible);
    return visible;
  };

  for (const field of fields) isVisible(field.id);
  return new Set([...visibility].filter(([, visible]) => visible).map(([id]) => id));
}

export function isMedicalFieldRequired(
  field: MedicalField,
  answers: MedicalAnswers,
  visibleFieldIds: ReadonlySet<string>,
  fields: readonly MedicalField[],
): boolean {
  if (!visibleFieldIds.has(field.id)) return false;
  if (field.required === true) return true;
  if (!field.requiredWhen) return false;
  const fieldsById = new Map<string, MedicalField>();
  for (const item of fields) {
    fieldsById.set(item.id, item);
    if (item.type === "repeatable_group") {
      for (const child of item.fields) fieldsById.set(child.id, child);
    }
  }
  return evaluateMedicalCondition(
    field.requiredWhen,
    answers,
    (fieldId) => visibleFieldIds.has(fieldId),
    fieldsById,
  );
}

export function parseMedicalRepeatableAnswer(raw: string | undefined): MedicalAnswers[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter(isRecord).map((entry) =>
          Object.fromEntries(
            Object.entries(entry).filter(([, item]) => typeof item === "string"),
          ) as MedicalAnswers,
        )
      : [];
  } catch {
    return [];
  }
}

export function medicalFieldOptionValues(field: MedicalField): string[] {
  if (field.type === "finding_state") {
    return field.states ?? ["not_collected", "not_examined", "not_assessable", "normal", "abnormal", "negative"];
  }
  return "options" in field ? field.options?.map(({ id }) => id) ?? [] : [];
}
