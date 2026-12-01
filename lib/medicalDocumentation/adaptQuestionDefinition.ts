import type { QuestionDefinition } from "@/lib/questionnaire/blockCatalog";
import type { MedicalQuestionAdapter, MedicalScalarField } from "./types";

const FINDING_STATE_LABELS = {
  not_collected: "Nicht erhoben",
  not_examined: "Nicht untersucht",
  not_assessable: "Nicht beurteilbar",
  normal: "Unauffällig",
  abnormal: "Auffällig",
  negative: "Konkret verneint",
} as const;

export function medicalFieldToQuestionDefinition(
  field: MedicalScalarField,
  required = field.required === true,
): QuestionDefinition {
  const options = field.type === "finding_state"
    ? Object.entries(FINDING_STATE_LABELS)
      .filter(([value]) => !field.states || field.states.includes(value as keyof typeof FINDING_STATE_LABELS))
      .map(([value, label]) => ({ value, label }))
    : "options" in field
      ? field.options?.map(({ id, label }) => ({ value: id, label }))
      : undefined;
  const type = field.type === "finding_state" ||
    field.type === "laterality" ||
    field.type === "anatomical_location"
    ? "select"
    : field.type;

  const question: MedicalQuestionAdapter = {
    id: field.id,
    text: field.label,
    type: type as MedicalQuestionAdapter["type"],
    required,
    ...(options ? { options } : {}),
    ...(field.helperText ? { helperText: field.helperText } : {}),
    ...(field.maxLength ? { maxLength: field.maxLength } : {}),
    ...(field.type === "number" && field.unit ? { unit: field.unit } : {}),
    ...(field.type === "number" && field.step ? { step: field.step } : {}),
  };
  return question;
}
