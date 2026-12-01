import {
  MEDICAL_CATALOG_SCHEMA_VERSION,
  MEDICAL_OUTPUT_VARIANTS,
  type MedicalCatalog,
  type MedicalCatalogValidationResult,
  type MedicalField,
  type MedicalFindingState,
  type MedicalValidationIssue,
} from "./types";

const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const FINDING_STATES: MedicalFindingState[] = [
  "not_collected",
  "not_examined",
  "not_assessable",
  "normal",
  "abnormal",
  "negative",
];
const FIELD_TYPES = new Set([
  "text",
  "textarea",
  "number",
  "date",
  "time",
  "select",
  "multi_select",
  "laterality",
  "anatomical_location",
  "finding_state",
  "repeatable_group",
]);
const ITEM_TYPES = new Set(["bodyText", "freeText", "measurement", "status", "listItem"]);
const ALLOWED_KEYS = {
  catalog: new Set(["id", "version", "schemaVersion", "title", "description", "isSynthetic", "clinicalReviewStatus", "sources", "outputVariants", "categories", "modules"]),
  category: new Set(["id", "label", "parentId"]),
  module: new Set(["id", "label", "description", "categoryId", "outputSlot", "sourceIds", "outputCompositions", "consistencyRules", "fields"]),
  field: new Set(["id", "label", "helperText", "required", "visibleWhen", "requiredWhen", "outputs", "type", "options", "exclusiveOptions", "states", "unit", "min", "max", "step", "maxLength", "anatomyDiagram", "anatomySideFieldId", "addEntryLabel", "maxEntries", "fields"]),
  choice: new Set(["id", "label"]),
  condition: new Set(["fieldId", "operator", "value", "all", "any", "not"]),
  output: new Set(["kind", "template", "itemType", "optionTexts", "separator", "stateTexts", "itemPrefix", "bindings"]),
  source: new Set(["id", "title", "organization", "version", "url", "accessedOn"]),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function boundedString(
  value: unknown,
  path: string,
  maxLength: number,
  issues: MedicalValidationIssue[],
) {
  if (typeof value !== "string" || value.length > maxLength) {
    issues.push({ path, message: `Muss Text mit höchstens ${maxLength} Zeichen sein.` });
  }
}

function checkKeys(
  value: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string,
  issues: MedicalValidationIssue[],
) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issues.push({ path: `${path}.${key}`, message: "Unbekanntes Feld." });
  }
}

function readConditionReferences(
  condition: unknown,
  path: string,
  issues: MedicalValidationIssue[],
): string[] {
  if (!isRecord(condition)) {
    issues.push({ path, message: "Bedingung muss ein Objekt sein." });
    return [];
  }
  checkKeys(condition, ALLOWED_KEYS.condition, path, issues);
  if (typeof condition.fieldId === "string") {
    const allowed = new Set([
      "equals",
      "notEquals",
      "contains",
      "isAnswered",
      "isEmpty",
      "greaterThan",
      "greaterThanOrEqual",
      "lessThan",
      "lessThanOrEqual",
    ]);
    if (!allowed.has(String(condition.operator))) {
      issues.push({ path: `${path}.operator`, message: "Unbekannter Bedingungsoperator." });
    }
    if (["isAnswered", "isEmpty"].includes(String(condition.operator))) {
      if ("value" in condition) issues.push({ path: `${path}.value`, message: "Dieser Operator erlaubt keinen Vergleichswert." });
    } else if (
      condition.value === undefined ||
      !(typeof condition.value === "string" || (typeof condition.value === "number" && Number.isFinite(condition.value)))
    ) {
      issues.push({ path: `${path}.value`, message: "Ein endlicher Zahlenwert oder Text ist erforderlich." });
    }
    return [condition.fieldId];
  }
  for (const operator of ["all", "any"] as const) {
    if (operator in condition) {
      const entries = condition[operator];
      if (!Array.isArray(entries) || entries.length === 0) {
        issues.push({ path: `${path}.${operator}`, message: "Erfordert mindestens eine Unterbedingung." });
        return [];
      }
      return entries.flatMap((entry, index) =>
        readConditionReferences(entry, `${path}.${operator}[${index}]`, issues),
      );
    }
  }
  if ("not" in condition) return readConditionReferences(condition.not, `${path}.not`, issues);
  issues.push({ path, message: "Erwartet fieldId, all, any oder not." });
  return [];
}

function validateConditionValues(
  condition: unknown,
  fieldsById: ReadonlyMap<string, Record<string, unknown>>,
  path: string,
  issues: MedicalValidationIssue[],
) {
  if (!isRecord(condition)) return;
  if (typeof condition.fieldId === "string") {
    const field = fieldsById.get(condition.fieldId);
    if (!field) return;
    const operator = String(condition.operator);
    const numericOperator = [
      "greaterThan",
      "greaterThanOrEqual",
      "lessThan",
      "lessThanOrEqual",
    ].includes(operator);
    if (numericOperator && (field.type !== "number" || typeof condition.value !== "number")) {
      issues.push({ path, message: "Numerische Vergleiche benötigen ein Zahlenfeld und einen numerischen Vergleichswert." });
    }
    if (operator === "contains" && field.type !== "multi_select") {
      issues.push({ path, message: "contains ist nur für Mehrfachauswahlfelder zulässig." });
    }
    if (["equals", "notEquals", "contains"].includes(operator)) {
      if (field.type === "number" && typeof condition.value !== "number") {
        issues.push({ path, message: "Vergleichswerte für Zahlenfelder müssen numerisch sein." });
      } else if (field.type !== "number" && field.type !== "text" && field.type !== "textarea" &&
          field.type !== "date" && field.type !== "time" && typeof condition.value === "string") {
        const options = field.type === "finding_state"
          ? Array.isArray(field.states) ? field.states : FINDING_STATES
          : Array.isArray(field.options)
            ? field.options.flatMap((option) => isRecord(option) && typeof option.id === "string" ? [option.id] : [])
            : [];
        if (!options.includes(condition.value)) {
          issues.push({ path, message: `Unbekannter Auswahlwert ${condition.value}.` });
        }
      }
    }
    return;
  }
  for (const operator of ["all", "any"] as const) {
    const entries = condition[operator];
    if (Array.isArray(entries)) {
      entries.forEach((entry, index) =>
        validateConditionValues(entry, fieldsById, `${path}.${operator}[${index}]`, issues),
      );
    }
  }
  if ("not" in condition) validateConditionValues(condition.not, fieldsById, `${path}.not`, issues);
}

function checkOutputRule(
  raw: unknown,
  field: MedicalField,
  variant: string,
  path: string,
  issues: MedicalValidationIssue[],
) {
  if (!isRecord(raw)) {
    issues.push({ path, message: "Ausgaberegel muss ein Objekt sein." });
    return;
  }
  checkKeys(raw, ALLOWED_KEYS.output, path, issues);
  const allowedKinds: Record<string, string[]> = {
    repeatable_group: ["repeatable"],
    finding_state: ["findingState"],
    select: ["options"],
    multi_select: ["options"],
    laterality: ["options"],
    anatomical_location: ["options"],
    text: ["value"],
    textarea: ["value"],
    number: ["value"],
    date: ["value"],
    time: ["value"],
  };
  if (typeof raw.kind !== "string" || !allowedKinds[field.type]?.includes(raw.kind)) {
    issues.push({ path: `${path}.kind`, message: "Ausgaberegel passt nicht zum Feldtyp." });
    return;
  }
  if (raw.itemType !== undefined && (typeof raw.itemType !== "string" || !ITEM_TYPES.has(raw.itemType))) {
    issues.push({ path: `${path}.itemType`, message: "Unbekannter SemanticDocument-Elementtyp." });
  }
  if (raw.separator !== undefined && typeof raw.separator !== "string") {
    issues.push({ path: `${path}.separator`, message: "Muss Text sein." });
  }
  if (raw.kind === "value") {
    if (typeof raw.template !== "string" || !raw.template.includes("{{value}}")) {
      issues.push({ path: `${path}.template`, message: "Die Textvorlage muss {{value}} enthalten." });
    } else if (/\{\{(?!value\}\}|label\}\}|unit\}\})[^}]*\}\}/.test(raw.template)) {
      issues.push({ path: `${path}.template`, message: "Die Textvorlage enthält einen nicht unterstützten Platzhalter." });
    }
  }
  if (raw.kind === "options") {
    if (raw.optionTexts !== undefined && !isRecord(raw.optionTexts)) {
      issues.push({ path: `${path}.optionTexts`, message: "Erwartet Zuordnungen von Options-IDs zu Ausgabetexten." });
    } else if (isRecord(raw.optionTexts)) {
      const options = "options" in field ? field.options ?? [] : [];
      for (const option of options) {
        if (!isNonEmptyString(raw.optionTexts[option.id])) {
          issues.push({ path: `${path}.optionTexts.${option.id}`, message: "Für jede Option ist ein Ausgabetext erforderlich." });
        }
      }
      if (raw.optionTexts === undefined && raw.template === undefined) {
        issues.push({ path, message: "Eine Optionsausgabe benötigt optionTexts oder eine Textvorlage." });
      }
      if (raw.template !== undefined && (
        typeof raw.template !== "string" ||
        !raw.template.includes("{{value}}") ||
        /\{\{(?!value\}\}|label\}\})[^}]*\}\}/.test(String(raw.template))
      )) {
        issues.push({ path: `${path}.template`, message: "Die Optionsvorlage muss {{value}} enthalten und darf nur {{value}} und {{label}} verwenden." });
      }
      for (const id of Object.keys(raw.optionTexts)) {
        if (!options.some((option) => option.id === id)) {
          issues.push({ path: `${path}.optionTexts.${id}`, message: "Referenziert eine unbekannte Option." });
        }
      }
    }
  }
  if (raw.kind === "findingState") {
    if (!isRecord(raw.stateTexts)) {
      issues.push({ path: `${path}.stateTexts`, message: "Erwartet Ausgabetexte für Befundzustände." });
    } else {
      for (const state of FINDING_STATES) {
        if (!isNonEmptyString(raw.stateTexts[state])) {
          issues.push({ path: `${path}.stateTexts.${state}`, message: "Für jeden Befundzustand ist ein Ausgabetext erforderlich." });
        } else if (/\{\{(?!label\}\})[^}]*\}\}/.test(String(raw.stateTexts[state]))) {
          issues.push({ path: `${path}.stateTexts.${state}`, message: "Nur der Platzhalter {{label}} ist in Befundzuständen zulässig." });
        } else if (String(raw.stateTexts[state]).length > 1000) {
          issues.push({ path: `${path}.stateTexts.${state}`, message: "Ausgabetext darf höchstens 1000 Zeichen enthalten." });
        }
      }
      if (isNonEmptyString(raw.stateTexts.negative) && !raw.stateTexts.negative.includes("{{label}}")) {
        issues.push({ path: `${path}.stateTexts.negative`, message: "Eine konkrete Verneinung muss das betroffene Feld mit {{label}} benennen." });
      }
      for (const state of Object.keys(raw.stateTexts)) {
        if (!FINDING_STATES.includes(state as MedicalFindingState)) {
          issues.push({ path: `${path}.stateTexts.${state}`, message: "Unbekannter Befundzustand." });
        }
      }
    }
  }
  if (raw.kind === "repeatable") {
    if (raw.itemPrefix !== undefined) {
      boundedString(raw.itemPrefix, `${path}.itemPrefix`, 100, issues);
    }
    if ((raw.template === undefined) !== (raw.bindings === undefined)) {
      issues.push({ path, message: "Zusammengesetzte Wiederholungen benötigen template und bindings gemeinsam." });
    }
    if (raw.template !== undefined && typeof raw.template !== "string") {
      issues.push({ path: `${path}.template`, message: "Muss Text sein." });
    }
    if (raw.template !== undefined && isRecord(raw.bindings)) {
      const childFields = field.type === "repeatable_group" ? field.fields : [];
      const childFieldsById = new Map(childFields.map((child) => [child.id, child]));
      const bindingNames = new Set(Object.keys(raw.bindings));
      const templateText = String(raw.template);
      const tokens = [...templateText.matchAll(/\{\{([a-z][a-z0-9]*)\}\}/g)].map((match) => match[1]);
      const conditions = [...templateText.matchAll(/\[\[\?([a-z][a-z0-9]*)\]\]/g)].map((match) => match[1]);
      const closingConditions = [...templateText.matchAll(/\[\[\/([a-z][a-z0-9]*)\]\]/g)].map((match) => match[1]);
      for (const token of [...tokens, ...conditions, ...closingConditions]) {
        if (!bindingNames.has(token)) {
          issues.push({ path: `${path}.template`, message: `Unbekannte Textbindung ${token}.` });
        }
      }
      const optionalOpeners = [...templateText.matchAll(/\[\[\?([a-z][a-z0-9]*)\]\]/g)].map((match) => match[1]);
      if (optionalOpeners.length !== closingConditions.length ||
          optionalOpeners.some((name, index) => name !== closingConditions[index])) {
        issues.push({ path: `${path}.template`, message: "Optionale Textabschnitte müssen korrekt mit [[?name]]...[[/name]] geschlossen werden." });
      }
      for (const [name, rawBinding] of Object.entries(raw.bindings)) {
        const bindingPath = `${path}.bindings.${name}`;
        if (!/^[a-z][a-z0-9]*$/.test(name)) {
          issues.push({ path: bindingPath, message: "Ungültiger Bindungsname." });
        }
        if (!isRecord(rawBinding)) {
          issues.push({ path: bindingPath, message: "Textbindung muss ein Objekt sein." });
          continue;
        }
        checkKeys(rawBinding, new Set(["fieldIds", "optionTexts", "separator", "prefix", "suffix", "capitalize"]), bindingPath, issues);
        if (!Array.isArray(rawBinding.fieldIds) || rawBinding.fieldIds.length === 0) {
          issues.push({ path: `${bindingPath}.fieldIds`, message: "Mindestens ein Feld ist erforderlich." });
          continue;
        }
        for (const fieldId of rawBinding.fieldIds) {
          const child = typeof fieldId === "string" ? childFieldsById.get(fieldId) : undefined;
          if (!child) {
            issues.push({ path: `${bindingPath}.fieldIds`, message: `Unbekanntes Wiederholungsfeld ${String(fieldId)}.` });
          }
        }
        if (rawBinding.optionTexts !== undefined) {
          if (!isRecord(rawBinding.optionTexts)) {
            issues.push({ path: `${bindingPath}.optionTexts`, message: "Erwartet Zuordnungen von Options-IDs zu Textfragmenten." });
          } else {
            for (const optionId of Object.keys(rawBinding.optionTexts)) {
              const found = rawBinding.fieldIds.some((fieldId) => {
                const child = typeof fieldId === "string" ? childFieldsById.get(fieldId) : undefined;
                return child?.options?.some((option) => option.id === optionId) === true ||
                  (child?.type === "finding_state" &&
                    (child.states ?? FINDING_STATES).includes(optionId as MedicalFindingState));
              });
              if (!found) issues.push({ path: `${bindingPath}.optionTexts.${optionId}`, message: "Referenziert keine Option der gebundenen Felder." });
              if (typeof rawBinding.optionTexts[optionId] !== "string") {
                issues.push({ path: `${bindingPath}.optionTexts.${optionId}`, message: "Textfragment muss eine Zeichenkette sein." });
              }
            }
          }
        }
        for (const key of ["separator", "prefix", "suffix"] as const) {
          if (rawBinding[key] !== undefined && typeof rawBinding[key] !== "string") {
            issues.push({ path: `${bindingPath}.${key}`, message: "Muss Text sein." });
          }
        }
        if (rawBinding.capitalize !== undefined && typeof rawBinding.capitalize !== "boolean") {
          issues.push({ path: `${bindingPath}.capitalize`, message: "Muss Boolean sein." });
        }
      }
    }
  }
  void variant;
}

function validateField(
  raw: unknown,
  path: string,
  issues: MedicalValidationIssue[],
  allFieldIds: Set<string>,
  conditions: Array<{ fieldId: string; refs: string[]; path: string; condition: unknown; scopeIds?: Set<string> }>,
  scopeIds?: Set<string>,
): raw is MedicalField {
  if (!isRecord(raw)) {
    issues.push({ path, message: "Feld muss ein Objekt sein." });
    return false;
  }
  checkKeys(raw, ALLOWED_KEYS.field, path, issues);
  if (typeof raw.id !== "string" || !ID_PATTERN.test(raw.id)) {
    issues.push({ path: `${path}.id`, message: "Ungültige stabile ID." });
  } else {
    if (allFieldIds.has(raw.id)) issues.push({ path: `${path}.id`, message: "Doppelte Feld-ID." });
    allFieldIds.add(raw.id);
  }
  if (!isNonEmptyString(raw.label)) issues.push({ path: `${path}.label`, message: "Beschriftung darf nicht leer sein." });
  else boundedString(raw.label, `${path}.label`, 160, issues);
  if (!FIELD_TYPES.has(String(raw.type))) issues.push({ path: `${path}.type`, message: "Unbekannter Feldtyp." });
  if (raw.required !== undefined && typeof raw.required !== "boolean") {
    issues.push({ path: `${path}.required`, message: "Muss Boolean sein." });
  }
  if (raw.helperText !== undefined) {
    boundedString(raw.helperText, `${path}.helperText`, 1000, issues);
  }
  if (raw.visibleWhen !== undefined) {
    const refs = readConditionReferences(raw.visibleWhen, `${path}.visibleWhen`, issues);
    conditions.push({ fieldId: String(raw.id), refs, path: `${path}.visibleWhen`, condition: raw.visibleWhen, ...(scopeIds ? { scopeIds } : {}) });
    for (const ref of refs) {
      if (scopeIds && !scopeIds.has(ref)) issues.push({ path: `${path}.visibleWhen`, message: `Unbekanntes Feld im Wiederholungsbereich: ${ref}.` });
    }
  }
  if (raw.requiredWhen !== undefined) {
    const refs = readConditionReferences(raw.requiredWhen, `${path}.requiredWhen`, issues);
    conditions.push({ fieldId: String(raw.id), refs, path: `${path}.requiredWhen`, condition: raw.requiredWhen, ...(scopeIds ? { scopeIds } : {}) });
    for (const ref of refs) {
      if (scopeIds && !scopeIds.has(ref)) issues.push({ path: `${path}.requiredWhen`, message: `Unbekanntes Feld im Wiederholungsbereich: ${ref}.` });
    }
  }
  if (raw.options !== undefined) {
    if (!Array.isArray(raw.options) || raw.options.length === 0) {
      issues.push({ path: `${path}.options`, message: "Auswahlfelder benötigen mindestens eine Option." });
    } else {
      const optionIds = new Set<string>();
      raw.options.forEach((option, index) => {
        const optionPath = `${path}.options[${index}]`;
        if (!isRecord(option)) {
          issues.push({ path: optionPath, message: "Option muss ein Objekt sein." });
          return;
        }
        checkKeys(option, ALLOWED_KEYS.choice, optionPath, issues);
        if (typeof option.id !== "string" || !ID_PATTERN.test(option.id)) {
          issues.push({ path: `${optionPath}.id`, message: "Ungültige stabile Options-ID." });
        } else if (optionIds.has(option.id)) {
          issues.push({ path: `${optionPath}.id`, message: "Doppelte Options-ID innerhalb des Feldes." });
        } else {
          optionIds.add(option.id);
        }
        if (!isNonEmptyString(option.label)) issues.push({ path: `${optionPath}.label`, message: "Optionslabel darf nicht leer sein." });
        else boundedString(option.label, `${optionPath}.label`, 160, issues);
      });
    }
  }
  const choiceType = ["select", "multi_select", "laterality", "anatomical_location"].includes(String(raw.type));
  if (choiceType && !Array.isArray(raw.options)) {
    issues.push({ path: `${path}.options`, message: "Dieser Feldtyp benötigt Optionen." });
  }
  if (!choiceType && raw.options !== undefined) {
    issues.push({ path: `${path}.options`, message: "Optionen sind für diesen Feldtyp nicht zulässig." });
  }
  if (raw.states !== undefined) {
    if (raw.type !== "finding_state") {
      issues.push({ path: `${path}.states`, message: "Zulässige Zustände können nur bei finding_state eingeschränkt werden." });
    } else if (
      !Array.isArray(raw.states) ||
      raw.states.length === 0 ||
      raw.states.some((state) => !FINDING_STATES.includes(state as MedicalFindingState)) ||
      new Set(raw.states).size !== raw.states.length
    ) {
      issues.push({ path: `${path}.states`, message: "Muss eine nichtleere, eindeutige Teilmenge der Befundzustände sein." });
    }
    if (raw.exclusiveOptions !== undefined) {
      if (raw.type !== "multi_select") {
        issues.push({ path: `${path}.exclusiveOptions`, message: "Ist nur für Mehrfachauswahlfelder zulässig." });
      } else if (
        !Array.isArray(raw.exclusiveOptions) ||
        raw.exclusiveOptions.length === 0 ||
        new Set(raw.exclusiveOptions).size !== raw.exclusiveOptions.length ||
        raw.exclusiveOptions.some((optionId) =>
          !Array.isArray(raw.options) ||
          !raw.options.some((option) => isRecord(option) && option.id === optionId),
        )
      ) {
        issues.push({ path: `${path}.exclusiveOptions`, message: "Muss eindeutige IDs aus den Optionen dieses Feldes enthalten." });
      }
    }
  }
  if (raw.type === "number") {
    for (const key of ["min", "max", "step"] as const) {
      if (raw[key] !== undefined && (typeof raw[key] !== "number" || !Number.isFinite(raw[key]))) {
        issues.push({ path: `${path}.${key}`, message: "Muss eine endliche Zahl sein." });
      }
    }
    if (typeof raw.min === "number" && typeof raw.max === "number" && raw.min > raw.max) {
      issues.push({ path, message: "Minimum darf Maximum nicht überschreiten." });
    }
    if (typeof raw.step === "number" && raw.step <= 0) issues.push({ path: `${path}.step`, message: "Schrittweite muss größer als 0 sein." });
    if (raw.unit !== undefined) {
      if (!isNonEmptyString(raw.unit)) issues.push({ path: `${path}.unit`, message: "Einheit darf nicht leer sein." });
      else boundedString(raw.unit, `${path}.unit`, 40, issues);
    }
  } else if (raw.min !== undefined || raw.max !== undefined || raw.step !== undefined || raw.unit !== undefined) {
    issues.push({ path, message: "min, max, step und unit sind nur für Zahlenfelder zulässig." });
  }
  if (raw.maxLength !== undefined && (!Number.isInteger(raw.maxLength) || Number(raw.maxLength) < 1 || Number(raw.maxLength) > 2000)) {
    issues.push({ path: `${path}.maxLength`, message: "Muss eine ganze Zahl zwischen 1 und 2000 sein." });
  }
  if (raw.maxLength !== undefined && raw.type !== "text" && raw.type !== "textarea") {
    issues.push({ path: `${path}.maxLength`, message: "maxLength ist nur für Textfelder zulässig." });
  }
  if (raw.anatomyDiagram !== undefined &&
      !["body", "head", "thorax", "spine", "upper-limb", "lower-limb", "pulses", "neuro"].includes(String(raw.anatomyDiagram))) {
    issues.push({ path: `${path}.anatomyDiagram`, message: "Unbekanntes anatomisches Schema." });
  }
  if (raw.anatomyDiagram !== undefined && raw.type !== "select") {
    issues.push({ path: `${path}.anatomyDiagram`, message: "Anatomische Diagramme benötigen ein einfaches Auswahlfeld." });
  }
  if (raw.anatomySideFieldId !== undefined &&
      (typeof raw.anatomySideFieldId !== "string" || !/^[a-z][a-z0-9-]*$/.test(raw.anatomySideFieldId))) {
    issues.push({ path: `${path}.anatomySideFieldId`, message: "Seitenfeld-ID ist ungültig." });
  }
  if (raw.anatomySideFieldId !== undefined && raw.anatomyDiagram === undefined) {
    issues.push({ path: `${path}.anatomySideFieldId`, message: "Eine Seitenfeld-ID erfordert ein anatomisches Schema." });
  }
  if (raw.anatomySideFieldId !== undefined && !scopeIds) {
    issues.push({ path: `${path}.anatomySideFieldId`, message: "Eine Seitenfeld-ID ist nur innerhalb einer wiederholbaren Gruppe zulässig." });
  }
  if (raw.type === "repeatable_group") {
    if (raw.maxEntries !== undefined && (!Number.isInteger(raw.maxEntries) || Number(raw.maxEntries) < 1 || Number(raw.maxEntries) > 100)) {
      issues.push({ path: `${path}.maxEntries`, message: "Muss eine ganze Zahl zwischen 1 und 100 sein." });
    }
    if (raw.addEntryLabel !== undefined) {
      if (!isNonEmptyString(raw.addEntryLabel)) issues.push({ path: `${path}.addEntryLabel`, message: "Schaltflächenbeschriftung darf nicht leer sein." });
      else boundedString(raw.addEntryLabel, `${path}.addEntryLabel`, 100, issues);
    }
    if (!Array.isArray(raw.fields) || raw.fields.length === 0) {
      issues.push({ path: `${path}.fields`, message: "Wiederholbare Gruppen benötigen Felder." });
    } else {
      const groupFields = raw.fields as unknown[];
      const localIds = new Set(groupFields.flatMap((field) =>
        isRecord(field) && typeof field.id === "string" ? [field.id] : [],
      ));
      groupFields.forEach((field, index) => {
        if (!isRecord(field) || typeof field.anatomySideFieldId !== "string") return;
        const sideField = groupFields.find((candidate) =>
          isRecord(candidate) && candidate.id === field.anatomySideFieldId,
        );
        if (!localIds.has(field.anatomySideFieldId) || !isRecord(sideField) ||
            !["select", "laterality"].includes(String(sideField.type))) {
          issues.push({
            path: `${path}.fields[${index}].anatomySideFieldId`,
            message: "Seitenfeld muss ein Auswahlfeld derselben wiederholbaren Gruppe sein.",
          });
        }
      });
      groupFields.forEach((field, index) => {
        if (isRecord(field) && field.type === "repeatable_group") {
          issues.push({ path: `${path}.fields[${index}].type`, message: "Wiederholbare Gruppen können nicht verschachtelt werden." });
        }
        validateField(field, `${path}.fields[${index}]`, issues, allFieldIds, conditions, localIds);
      });
    }
  } else if ("fields" in raw || "maxEntries" in raw || "addEntryLabel" in raw) {
    issues.push({ path, message: "Gruppeneigenschaften sind nur für repeatable_group zulässig." });
  }
  if (!isRecord(raw.outputs)) {
    issues.push({ path: `${path}.outputs`, message: "Ausgaberegeln sind erforderlich." });
  } else {
    for (const variant of Object.keys(raw.outputs)) {
      if (!MEDICAL_OUTPUT_VARIANTS.includes(variant as (typeof MEDICAL_OUTPUT_VARIANTS)[number])) {
        issues.push({ path: `${path}.outputs.${variant}`, message: "Unbekannte Ausgabevariante." });
      } else {
        checkOutputRule(raw.outputs[variant], raw as unknown as MedicalField, variant, `${path}.outputs.${variant}`, issues);
      }
    }
    if (!raw.outputs.krankenblatt) {
      issues.push({ path: `${path}.outputs.krankenblatt`, message: "Für den Krankenblatttext ist eine Ausgaberegel erforderlich." });
    }
  }
  return true;
}

function detectCycles(
  graph: Map<string, Array<{ id: string; path: string }>>,
  issues: MedicalValidationIssue[],
) {
  const active = new Set<string>();
  const complete = new Set<string>();
  const visit = (id: string, originPath: string) => {
    if (active.has(id)) {
      issues.push({ path: originPath, message: `Zyklische Abhängigkeit über Feld ${id}.` });
      return;
    }
    if (complete.has(id)) return;
    active.add(id);
    for (const next of graph.get(id) ?? []) visit(next.id, next.path);
    active.delete(id);
    complete.add(id);
  };
  for (const id of graph.keys()) visit(id, id);
}

export function validateMedicalCatalog(raw: unknown): MedicalCatalogValidationResult {
  const issues: MedicalValidationIssue[] = [];
  if (!isRecord(raw)) return { ok: false, issues: [{ path: "$", message: "Katalog muss ein Objekt sein." }] };
  checkKeys(raw, ALLOWED_KEYS.catalog, "$", issues);
  if (typeof raw.id !== "string" || !ID_PATTERN.test(raw.id)) issues.push({ path: "$.id", message: "Ungültige stabile Katalog-ID." });
  if (typeof raw.version !== "string" || !VERSION_PATTERN.test(raw.version)) issues.push({ path: "$.version", message: "Version muss dem Muster MAJOR.MINOR.PATCH entsprechen." });
  if (raw.schemaVersion !== MEDICAL_CATALOG_SCHEMA_VERSION) issues.push({ path: "$.schemaVersion", message: `Nur Schema-Version ${MEDICAL_CATALOG_SCHEMA_VERSION} wird unterstützt.` });
  if (!isNonEmptyString(raw.title)) issues.push({ path: "$.title", message: "Katalogtitel darf nicht leer sein." });
  else boundedString(raw.title, "$.title", 160, issues);
  if (raw.description !== undefined) boundedString(raw.description, "$.description", 1000, issues);
  if (typeof raw.isSynthetic !== "boolean") issues.push({ path: "$.isSynthetic", message: "Muss Boolean sein." });
  const reviewStatuses = new Set(["not_reviewed", "reviewed", "approved"]);
  if (raw.clinicalReviewStatus !== undefined &&
      (typeof raw.clinicalReviewStatus !== "string" || !reviewStatuses.has(raw.clinicalReviewStatus))) {
    issues.push({ path: "$.clinicalReviewStatus", message: "Unbekannter fachlicher Prüfstatus." });
  }
  if (raw.isSynthetic === false && raw.clinicalReviewStatus === undefined) {
    issues.push({ path: "$.clinicalReviewStatus", message: "Nicht-synthetische Kataloge benötigen einen expliziten fachlichen Prüfstatus." });
  }
  if (raw.clinicalReviewStatus === "approved" && raw.isSynthetic === true) {
    issues.push({ path: "$.clinicalReviewStatus", message: "Synthetische Kataloge können nicht fachlich freigegeben werden." });
  }
  if (raw.sources !== undefined) {
    if (!Array.isArray(raw.sources)) {
      issues.push({ path: "$.sources", message: "Quellen müssen als Liste angegeben werden." });
    } else {
      const sourceIds = new Set<string>();
      raw.sources.forEach((source, index) => {
        const path = `$.sources[${index}]`;
        if (!isRecord(source)) {
          issues.push({ path, message: "Quelle muss ein Objekt sein." });
          return;
        }
        checkKeys(source, ALLOWED_KEYS.source, path, issues);
        for (const key of ["id", "title", "organization", "version", "url", "accessedOn"]) {
          if (!isNonEmptyString(source[key])) issues.push({ path: `${path}.${key}`, message: "Quellenangabe darf nicht leer sein." });
        }
        if (typeof source.id === "string") {
          if (!ID_PATTERN.test(source.id)) issues.push({ path: `${path}.id`, message: "Ungültige Quellen-ID." });
          if (sourceIds.has(source.id)) issues.push({ path: `${path}.id`, message: "Doppelte Quellen-ID." });
          sourceIds.add(source.id);
        }
        if (typeof source.url === "string" && !/^https:\/\/\S+$/.test(source.url)) {
          issues.push({ path: `${path}.url`, message: "Quellen-URL muss HTTPS verwenden." });
        }
        if (typeof source.accessedOn === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(source.accessedOn)) {
          issues.push({ path: `${path}.accessedOn`, message: "Abrufdatum muss YYYY-MM-DD sein." });
        }
      });
    }
  }
  if (raw.isSynthetic === false &&
      (!Array.isArray(raw.sources) || raw.sources.length === 0)) {
    issues.push({ path: "$.sources", message: "Nicht-synthetische Kataloge benötigen dokumentierte Quellen." });
  }
  const catalogSourceIds = new Set(
    Array.isArray(raw.sources)
      ? raw.sources.flatMap((source) => isRecord(source) && typeof source.id === "string" ? [source.id] : [])
      : [],
  );
  if (!isRecord(raw.outputVariants)) {
    issues.push({ path: "$.outputVariants", message: "Ausgabevarianten sind erforderlich." });
  } else {
    for (const variant of MEDICAL_OUTPUT_VARIANTS) {
      if (!isNonEmptyString(raw.outputVariants[variant])) issues.push({ path: `$.outputVariants.${variant}`, message: "Beschriftung ist erforderlich." });
    }
    for (const variant of Object.keys(raw.outputVariants)) {
      if (!MEDICAL_OUTPUT_VARIANTS.includes(variant as (typeof MEDICAL_OUTPUT_VARIANTS)[number])) {
        issues.push({ path: `$.outputVariants.${variant}`, message: "Unbekannte Ausgabevariante." });
      }
    }
  }

  const categories = new Map<string, string | null>();
  if (!Array.isArray(raw.categories) || raw.categories.length === 0) {
    issues.push({ path: "$.categories", message: "Mindestens eine Kategorie ist erforderlich." });
  } else {
    raw.categories.forEach((entry, index) => {
      const path = `$.categories[${index}]`;
      if (!isRecord(entry)) {
        issues.push({ path, message: "Kategorie muss ein Objekt sein." });
        return;
      }
      checkKeys(entry, ALLOWED_KEYS.category, path, issues);
      if (typeof entry.id !== "string" || !ID_PATTERN.test(entry.id)) issues.push({ path: `${path}.id`, message: "Ungültige stabile Kategorie-ID." });
      else if (categories.has(entry.id)) issues.push({ path: `${path}.id`, message: "Doppelte Kategorie-ID." });
      else categories.set(entry.id, typeof entry.parentId === "string" ? entry.parentId : null);
      if (!isNonEmptyString(entry.label)) issues.push({ path: `${path}.label`, message: "Kategoriename darf nicht leer sein." });
      else boundedString(entry.label, `${path}.label`, 160, issues);
      if (entry.parentId !== null && typeof entry.parentId !== "string") issues.push({ path: `${path}.parentId`, message: "Muss eine Kategorie-ID oder null sein." });
    });
  }
  for (const [id, parentId] of categories) {
    if (parentId !== null && !categories.has(parentId)) issues.push({ path: `$.categories.${id}.parentId`, message: `Unbekannte übergeordnete Kategorie ${parentId}.` });
  }
  const categoryGraph = new Map<string, Array<{ id: string; path: string }>>();
  for (const [id, parentId] of categories) categoryGraph.set(id, parentId ? [{ id: parentId, path: `$.categories.${id}.parentId` }] : []);
  detectCycles(categoryGraph, issues);

  const modules = new Map<string, string>();
  const allFieldIds = new Set<string>();
  const conditions: Array<{ fieldId: string; refs: string[]; path: string; condition: unknown; scopeIds?: Set<string> }> = [];
  if (!Array.isArray(raw.modules) || raw.modules.length === 0) {
    issues.push({ path: "$.modules", message: "Mindestens ein Modul ist erforderlich." });
  } else {
    raw.modules.forEach((entry, index) => {
      const path = `$.modules[${index}]`;
      if (!isRecord(entry)) {
        issues.push({ path, message: "Modul muss ein Objekt sein." });
        return;
      }
      checkKeys(entry, ALLOWED_KEYS.module, path, issues);
      if (typeof entry.id !== "string" || !ID_PATTERN.test(entry.id)) issues.push({ path: `${path}.id`, message: "Ungültige stabile Modul-ID." });
      else if (modules.has(entry.id)) issues.push({ path: `${path}.id`, message: "Doppelte Modul-ID." });
      else modules.set(entry.id, String(entry.categoryId ?? ""));
      if (!isNonEmptyString(entry.label)) issues.push({ path: `${path}.label`, message: "Modulname darf nicht leer sein." });
      else boundedString(entry.label, `${path}.label`, 160, issues);
      if (!categories.has(String(entry.categoryId))) issues.push({ path: `${path}.categoryId`, message: "Referenziert eine unbekannte Kategorie." });
      if (typeof entry.outputSlot !== "number" || ![1, 2, 3].includes(entry.outputSlot)) issues.push({ path: `${path}.outputSlot`, message: "Ausgabebereich muss die Zahl 1, 2 oder 3 sein." });
      if (entry.description !== undefined) boundedString(entry.description, `${path}.description`, 1000, issues);
      if (entry.sourceIds !== undefined) {
        if (!Array.isArray(entry.sourceIds) || new Set(entry.sourceIds).size !== entry.sourceIds.length) {
          issues.push({ path: `${path}.sourceIds`, message: "Quellenreferenzen müssen eine eindeutige Liste sein." });
        } else {
          entry.sourceIds.forEach((sourceId, sourceIndex) => {
            if (typeof sourceId !== "string" || !catalogSourceIds.has(sourceId)) {
              issues.push({ path: `${path}.sourceIds[${sourceIndex}]`, message: `Unbekannte Katalogquelle ${String(sourceId)}.` });
            }
          });
        }
      }
      if (!Array.isArray(entry.fields) || entry.fields.length === 0) issues.push({ path: `${path}.fields`, message: "Modul benötigt mindestens ein Feld." });
      else {
        entry.fields.forEach((field, fieldIndex) => validateField(
          field,
          `${path}.fields[${fieldIndex}]`,
          issues,
          allFieldIds,
          conditions,
        ));
        const rootFields = entry.fields.filter(isRecord);
        const rootFieldsById = new Map(
          rootFields.filter((field) => typeof field.id === "string").map((field) => [String(field.id), field]),
        );
        if (entry.outputCompositions !== undefined) {
          if (!Array.isArray(entry.outputCompositions)) {
            issues.push({ path: `${path}.outputCompositions`, message: "Muss eine Liste sein." });
          } else {
            const compositionIds = new Set<string>();
            entry.outputCompositions.forEach((rawComposition, compositionIndex) => {
              const compositionPath = `${path}.outputCompositions[${compositionIndex}]`;
              if (!isRecord(rawComposition)) {
                issues.push({ path: compositionPath, message: "Textkomposition muss ein Objekt sein." });
                return;
              }
              checkKeys(rawComposition, new Set(["id", "fieldIds", "template", "bindings", "itemType"]), compositionPath, issues);
              if (typeof rawComposition.id !== "string" || !ID_PATTERN.test(rawComposition.id)) {
                issues.push({ path: `${compositionPath}.id`, message: "Ungültige Kompositions-ID." });
              } else if (compositionIds.has(rawComposition.id)) {
                issues.push({ path: `${compositionPath}.id`, message: "Doppelte Kompositions-ID." });
              } else compositionIds.add(rawComposition.id);
              if (!Array.isArray(rawComposition.fieldIds) || rawComposition.fieldIds.length === 0) {
                issues.push({ path: `${compositionPath}.fieldIds`, message: "Mindestens ein Modulfeld ist erforderlich." });
              } else {
                if (new Set(rawComposition.fieldIds).size !== rawComposition.fieldIds.length) {
                  issues.push({ path: `${compositionPath}.fieldIds`, message: "Feldreferenzen müssen eindeutig sein." });
                }
                for (const fieldId of rawComposition.fieldIds) {
                  if (typeof fieldId !== "string" || !rootFieldsById.has(fieldId)) {
                    issues.push({ path: `${compositionPath}.fieldIds`, message: `Unbekanntes Modulfeld ${String(fieldId)}.` });
                  }
                }
              }
              if (typeof rawComposition.template !== "string" || !rawComposition.template.trim()) {
                issues.push({ path: `${compositionPath}.template`, message: "Eine nichtleere Textvorlage ist erforderlich." });
              }
              if (!isRecord(rawComposition.bindings) || Object.keys(rawComposition.bindings).length === 0) {
                issues.push({ path: `${compositionPath}.bindings`, message: "Mindestens eine Textbindung ist erforderlich." });
                return;
              }
              const names = new Set(Object.keys(rawComposition.bindings));
              const template = typeof rawComposition.template === "string" ? rawComposition.template : "";
              const tokens = [...template.matchAll(/\{\{([a-z][a-z0-9]*)\}\}/g)].map((match) => match[1]);
              const conditionsInTemplate = [...template.matchAll(/\[\[\?([a-z][a-z0-9]*)\]\]/g)].map((match) => match[1]);
              const closers = [...template.matchAll(/\[\[\/([a-z][a-z0-9]*)\]\]/g)].map((match) => match[1]);
              if ([...tokens, ...conditionsInTemplate, ...closers].some((name) => !names.has(name))) {
                issues.push({ path: `${compositionPath}.template`, message: "Vorlage enthält eine nicht definierte Textbindung." });
              }
              if (conditionsInTemplate.length !== closers.length ||
                  conditionsInTemplate.some((name, conditionIndex) => name !== closers[conditionIndex])) {
                issues.push({ path: `${compositionPath}.template`, message: "Optionale Textabschnitte sind nicht korrekt geschlossen." });
              }
              for (const [name, rawBinding] of Object.entries(rawComposition.bindings)) {
                const bindingPath = `${compositionPath}.bindings.${name}`;
                if (!/^[a-z][a-z0-9]*$/.test(name) || !isRecord(rawBinding)) {
                  issues.push({ path: bindingPath, message: "Ungültige Textbindung." });
                  continue;
                }
                checkKeys(rawBinding, new Set(["fieldIds", "optionTexts", "separator", "prefix", "suffix", "capitalize"]), bindingPath, issues);
                if (!Array.isArray(rawBinding.fieldIds) || rawBinding.fieldIds.length === 0) {
                  issues.push({ path: `${bindingPath}.fieldIds`, message: "Mindestens ein Feld ist erforderlich." });
                  continue;
                }
                for (const fieldId of rawBinding.fieldIds) {
                  if (typeof fieldId !== "string" ||
                      !rootFieldsById.has(fieldId) ||
                      !Array.isArray(rawComposition.fieldIds) ||
                      !rawComposition.fieldIds.includes(fieldId)) {
                    issues.push({ path: `${bindingPath}.fieldIds`, message: `Feld ${String(fieldId)} muss ein gebundenes Feld dieser Komposition sein.` });
                  }
                }
              }
            });
          }
        }
        if (entry.consistencyRules !== undefined) {
          if (!Array.isArray(entry.consistencyRules)) {
            issues.push({ path: `${path}.consistencyRules`, message: "Muss eine Liste sein." });
          } else {
            const ruleIds = new Set<string>();
            entry.consistencyRules.forEach((rawRule, ruleIndex) => {
              const rulePath = `${path}.consistencyRules[${ruleIndex}]`;
              if (!isRecord(rawRule)) {
                issues.push({ path: rulePath, message: "Konsistenzregel muss ein Objekt sein." });
                return;
              }
              checkKeys(rawRule, new Set(["id", "severity", "when", "message"]), rulePath, issues);
              if (typeof rawRule.id !== "string" || !ID_PATTERN.test(rawRule.id) || ruleIds.has(rawRule.id)) {
                issues.push({ path: `${rulePath}.id`, message: "Konsistenzregel benötigt eine eindeutige stabile ID." });
              } else ruleIds.add(rawRule.id);
              if (rawRule.severity !== "error" && rawRule.severity !== "warning") {
                issues.push({ path: `${rulePath}.severity`, message: "Schweregrad muss error oder warning sein." });
              }
              if (!isNonEmptyString(rawRule.message)) boundedString(rawRule.message, `${rulePath}.message`, 500, issues);
              else boundedString(rawRule.message, `${rulePath}.message`, 500, issues);
              const refs = readConditionReferences(rawRule.when, `${rulePath}.when`, issues);
              refs.forEach((fieldId) => {
                if (!rootFieldsById.has(fieldId)) {
                  issues.push({ path: `${rulePath}.when`, message: `Konsistenzregeln dürfen nur Felder desselben Moduls referenzieren (${fieldId}).` });
                }
              });
              validateConditionValues(rawRule.when, rootFieldsById, `${rulePath}.when`, issues);
            });
          }
        }
      }
    });
  }

  const globalIds = new Set<string>();
  const rawFieldsById = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw.modules)) {
    const collectFields = (fields: unknown[], rootLevel: boolean) => {
      for (const field of fields) {
        if (!isRecord(field) || typeof field.id !== "string") continue;
        rawFieldsById.set(field.id, field);
        if (rootLevel) globalIds.add(field.id);
        if (field.type === "repeatable_group") {
          if (Array.isArray(field.fields)) collectFields(field.fields, false);
        }
      }
    };
    for (const module of raw.modules) {
      if (isRecord(module) && Array.isArray(module.fields)) collectFields(module.fields, true);
    }
  }
  for (const { fieldId, refs, path, condition, scopeIds } of conditions) {
    const allowedRefs = scopeIds ?? globalIds;
    for (const ref of refs) {
      if (!allFieldIds.has(ref)) {
        issues.push({ path, message: `Unbekannte Feldreferenz ${ref}.` });
      } else if (!allowedRefs.has(ref)) {
        issues.push({ path, message: `Feldreferenz ${ref} liegt außerhalb des zulässigen Geltungsbereichs.` });
      }
    }
    if (refs.some((ref) => ref === fieldId)) issues.push({ path, message: "Ein Feld darf nicht von sich selbst abhängen." });
    validateConditionValues(condition, rawFieldsById, path, issues);
  }
  const conditionGraph = new Map<string, Array<{ id: string; path: string }>>();
  for (const id of globalIds) conditionGraph.set(id, []);
  for (const { fieldId, refs, path } of conditions) {
    if (!conditionGraph.has(fieldId)) continue;
    conditionGraph.get(fieldId)!.push(...refs.filter((ref) => conditionGraph.has(ref)).map((id) => ({ id, path })));
  }
  detectCycles(conditionGraph, issues);
  const localConditionGraph = new Map<string, Array<{ id: string; path: string }>>();
  for (const { fieldId, refs, path, scopeIds } of conditions) {
    if (!scopeIds) continue;
    localConditionGraph.set(fieldId, [
      ...(localConditionGraph.get(fieldId) ?? []),
      ...refs.filter((ref) => scopeIds.has(ref)).map((id) => ({ id, path })),
    ]);
    for (const id of scopeIds) if (!localConditionGraph.has(id)) localConditionGraph.set(id, []);
  }
  detectCycles(localConditionGraph, issues);

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: raw as unknown as MedicalCatalog };
}
