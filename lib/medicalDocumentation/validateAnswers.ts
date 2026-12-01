import { parseMultiSelectValue } from "@/lib/questionnaire/multiSelect";
import {
  computeVisibleMedicalFieldIds,
  evaluateMedicalCondition,
  isMedicalFieldRequired,
  medicalFieldOptionValues,
  parseMedicalRepeatableAnswer,
} from "./conditions";
import type {
  MedicalAnswers,
  MedicalField,
  MedicalModule,
  MedicalScalarField,
  MedicalValidationIssue,
} from "./types";

function isPresent(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validateScalarValue(
  field: MedicalScalarField,
  value: string,
  path: string,
  issues: MedicalValidationIssue[],
) {
  if (field.type === "number") {
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()) || !Number.isFinite(Number(value))) {
      issues.push({ path, message: "Bitte eine gültige Zahl eingeben." });
      return;
    }
    const number = Number(value);
    if (field.min !== undefined && number < field.min) issues.push({ path, message: `Der Wert muss mindestens ${field.min} betragen.` });
    if (field.max !== undefined && number > field.max) issues.push({ path, message: `Der Wert darf höchstens ${field.max} betragen.` });
    if (field.step !== undefined) {
      const base = field.min ?? 0;
      const steps = (number - base) / field.step;
      if (Math.abs(steps - Math.round(steps)) > 1e-8) issues.push({ path, message: `Der Wert muss in Schritten von ${field.step} eingegeben werden.` });
    }
  } else if (field.type === "date" && !validDate(value)) {
    issues.push({ path, message: "Bitte ein gültiges Datum eingeben." });
  } else if (field.type === "time" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    issues.push({ path, message: "Bitte eine gültige Uhrzeit eingeben." });
  } else if (["select", "laterality", "anatomical_location", "finding_state"].includes(field.type)) {
    if (!medicalFieldOptionValues(field).includes(value)) issues.push({ path, message: "Bitte einen gültigen Auswahlwert wählen." });
  } else if (field.type === "multi_select") {
    const allowed = medicalFieldOptionValues(field);
    const selected = parseMultiSelectValue(value, allowed);
    if (selected.length === 0 || selected.some((item) => !allowed.includes(item))) {
      issues.push({ path, message: "Bitte gültige Auswahlwerte wählen." });
    }
    if (field.exclusiveOptions?.some((item) => selected.includes(item)) && selected.length > 1) {
      issues.push({ path, message: "Diese Auswahl schließt weitere Optionen aus." });
    }
  } else if (field.maxLength !== undefined && value.length > field.maxLength) {
    issues.push({ path, message: `Die Eingabe darf höchstens ${field.maxLength} Zeichen enthalten.` });
  }
}

function validateFields(
  fields: readonly MedicalField[],
  answers: MedicalAnswers,
  pathPrefix: string,
  issues: MedicalValidationIssue[],
) {
  const visible = computeVisibleMedicalFieldIds(fields, answers);
  for (const field of fields) {
    if (!visible.has(field.id)) continue;
    const raw = answers[field.id];
    if (!isPresent(raw)) {
      if (isMedicalFieldRequired(field, answers, visible, fields)) {
        issues.push({ path: `${pathPrefix}${field.id}`, message: "Dieses Feld ist erforderlich." });
      }
      continue;
    }
    if (field.type !== "repeatable_group") {
      validateScalarValue(field, raw, `${pathPrefix}${field.id}`, issues);
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      issues.push({ path: `${pathPrefix}${field.id}`, message: "Wiederholbare Angaben sind ungültig." });
      continue;
    }
    if (!Array.isArray(parsed)) {
      issues.push({ path: `${pathPrefix}${field.id}`, message: "Wiederholbare Angaben müssen eine Liste sein." });
      continue;
    }
    if (parsed.some((entry) => entry === null || typeof entry !== "object" || Array.isArray(entry))) {
      issues.push({ path: `${pathPrefix}${field.id}`, message: "Jeder Wiederholungseintrag muss ein Objekt sein." });
      continue;
    }
    if (parsed.length === 0 && isMedicalFieldRequired(field, answers, visible, fields)) {
      issues.push({ path: `${pathPrefix}${field.id}`, message: "Mindestens ein Eintrag ist erforderlich." });
    }
    const maxEntries = field.maxEntries ?? 20;
    if (parsed.length > maxEntries) {
      issues.push({ path: `${pathPrefix}${field.id}`, message: `Es sind höchstens ${maxEntries} Einträge zulässig.` });
    }
    parsed.forEach((entry, index) => {
      const row = Object.fromEntries(
        Object.entries(entry).filter(([, value]) => typeof value === "string"),
      ) as MedicalAnswers;
      const allowedIds = new Set(field.fields.map(({ id }) => id));
      if (Object.keys(entry).some((key) => !allowedIds.has(key)) ||
          Object.values(entry).some((value) => typeof value !== "string")) {
        issues.push({ path: `${pathPrefix}${field.id}[${index}]`, message: "Der Eintrag enthält ungültige Felder." });
      }
      validateFields(field.fields, row, `${pathPrefix}${field.id}[${index}].`, issues);
    });
  }
}

export function validateMedicalAnswers(
  modules: readonly MedicalModule[],
  answers: MedicalAnswers,
): MedicalValidationIssue[] {
  const fields = modules.flatMap((module) => module.fields);
  const issues: MedicalValidationIssue[] = [];
  validateFields(fields, answers, "", issues);
  for (const module of modules) {
    if (!module.consistencyRules?.length) continue;
    const visible = computeVisibleMedicalFieldIds(module.fields, answers);
    const fieldsById = new Map(module.fields.map((field) => [field.id, field]));
    for (const rule of module.consistencyRules) {
      if (evaluateMedicalCondition(rule.when, answers, (fieldId) => visible.has(fieldId), fieldsById)) {
        issues.push({
          path: `${module.id}.${rule.id}`,
          message: rule.message,
          severity: rule.severity,
        });
      }
    }
  }
  return issues;
}

export function parseRepeatableRowsForEditor(value: string | undefined): MedicalAnswers[] {
  return parseMedicalRepeatableAnswer(value);
}
