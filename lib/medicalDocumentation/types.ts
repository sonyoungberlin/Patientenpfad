import type { DocumentationItemType, QuestionDefinition } from "@/lib/questionnaire/blockCatalog";

export const MEDICAL_CATALOG_SCHEMA_VERSION = 1 as const;

export const MEDICAL_OUTPUT_VARIANTS = [
  "krankenblatt",
  "facharztbrief",
  "patientenbrief",
] as const;

export type MedicalOutputVariant = (typeof MEDICAL_OUTPUT_VARIANTS)[number];
export type MedicalOutputSlot = 1 | 2 | 3;
export type MedicalFindingState =
  | "not_collected"
  | "not_examined"
  | "not_assessable"
  | "normal"
  | "abnormal"
  | "negative";

export type MedicalAnatomyDiagram =
  | "body"
  | "head"
  | "thorax"
  | "spine"
  | "upper-limb"
  | "lower-limb"
  | "pulses"
  | "neuro";

export type MedicalConditionOperator =
  | "equals"
  | "notEquals"
  | "contains"
  | "isAnswered"
  | "isEmpty"
  | "greaterThan"
  | "greaterThanOrEqual"
  | "lessThan"
  | "lessThanOrEqual";

export type MedicalCondition =
  | {
      fieldId: string;
      operator: MedicalConditionOperator;
      value?: string | number;
    }
  | { all: MedicalCondition[] }
  | { any: MedicalCondition[] }
  | { not: MedicalCondition };

export type MedicalOutputRule =
  | {
      kind: "value";
      template: string;
      itemType?: Exclude<DocumentationItemType, "heading">;
    }
  | {
      kind: "options";
      optionTexts?: Record<string, string>;
      template?: string;
      separator?: string;
      itemType?: Exclude<DocumentationItemType, "heading">;
    }
  | {
      kind: "findingState";
      stateTexts: Partial<Record<MedicalFindingState, string>>;
      itemType?: Exclude<DocumentationItemType, "heading">;
    }
  | {
      kind: "repeatable";
      itemPrefix?: string;
      separator?: string;
      template?: string;
      bindings?: Record<string, MedicalCompositionBinding>;
      itemType?: Exclude<DocumentationItemType, "heading">;
    };

export type MedicalCompositionBinding = {
  fieldIds: string[];
  optionTexts?: Record<string, string>;
  separator?: string;
  prefix?: string;
  suffix?: string;
  capitalize?: boolean;
};

export type MedicalOutputComposition = {
  id: string;
  fieldIds: string[];
  template: string;
  bindings: Record<string, MedicalCompositionBinding>;
  itemType?: "bodyText" | "freeText" | "measurement" | "status" | "listItem";
};

export type MedicalConsistencyRule = {
  id: string;
  severity: "error" | "warning";
  when: MedicalCondition;
  message: string;
};

type MedicalFieldBase = {
  id: string;
  label: string;
  helperText?: string;
  required?: boolean;
  visibleWhen?: MedicalCondition;
  requiredWhen?: MedicalCondition;
  outputs: Partial<Record<MedicalOutputVariant, MedicalOutputRule>>;
};

export type MedicalChoice = {
  id: string;
  label: string;
};

export type MedicalScalarField = MedicalFieldBase & {
  type:
    | "text"
    | "textarea"
    | "number"
    | "date"
    | "time"
    | "select"
    | "multi_select"
    | "laterality"
    | "anatomical_location"
    | "finding_state";
  options?: MedicalChoice[];
  exclusiveOptions?: string[];
  states?: MedicalFindingState[];
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  anatomyDiagram?: MedicalAnatomyDiagram;
  anatomySideFieldId?: string;
};

export type MedicalRepeatableField = MedicalFieldBase & {
  type: "repeatable_group";
  addEntryLabel?: string;
  maxEntries?: number;
  fields: MedicalScalarField[];
};

export type MedicalField = MedicalScalarField | MedicalRepeatableField;

export type MedicalCategory = {
  id: string;
  label: string;
  parentId: string | null;
};

export type MedicalModule = {
  id: string;
  label: string;
  description?: string;
  categoryId: string;
  outputSlot: MedicalOutputSlot;
  sourceIds?: string[];
  outputCompositions?: MedicalOutputComposition[];
  consistencyRules?: MedicalConsistencyRule[];
  fields: MedicalField[];
};

export type MedicalCatalog = {
  id: string;
  version: string;
  schemaVersion: typeof MEDICAL_CATALOG_SCHEMA_VERSION;
  title: string;
  description?: string;
  isSynthetic: boolean;
  clinicalReviewStatus?: "not_reviewed" | "reviewed" | "approved";
  sources?: MedicalCatalogSource[];
  outputVariants: Record<MedicalOutputVariant, string>;
  categories: MedicalCategory[];
  modules: MedicalModule[];
};

export type MedicalCatalogSource = {
  id: string;
  title: string;
  organization: string;
  version: string;
  url: string;
  accessedOn: string;
};

export type MedicalAnswers = Record<string, string>;

export type MedicalValidationIssue = {
  path: string;
  message: string;
  severity?: "error" | "warning";
};

export type MedicalCatalogValidationResult =
  | { ok: true; value: MedicalCatalog }
  | { ok: false; issues: MedicalValidationIssue[] };

export type MedicalQuestionAdapter = Pick<
  QuestionDefinition,
  | "id"
  | "text"
  | "type"
  | "required"
  | "options"
  | "helperText"
  | "maxLength"
  | "unit"
  | "step"
>;
