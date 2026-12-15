"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { QuestionDefinition, QuestionType, RepeatableGroupFieldDef } from "@/lib/questionnaire/blockCatalog";
import type { QuestionnaireLanguage } from "@/lib/questionnaire/i18n";
import { PersonalLinkNotice } from "@/components/PersonalLinkNotice";
import {
  ALLOWED_ANSWER_CHARACTERS_HTML_PATTERN,
  answerCharactersErrorMessage,
  validateAnswerCharacters,
} from "@/lib/questionnaire/validateAnswerCharacters";
import {
  computeVisibleQuestionIds,
  computeVisibleBlockIds,
  type ConditionalRule,
} from "@/lib/questionnaire/conditionalLogic";
import type { FrozenBlock } from "@/lib/questionnaire/frozenBlocks";
import { computeAllDerivedValues, type DerivedValues } from "@/lib/questionnaire/derivedValues";
import { buildDerivedValueLines } from "@/lib/questionnaire/formatAnswer";
import {
  MAIN_GATE_QUESTION_IDS,
  QuestionField as ChoiceButtonQuestionField,
  RepeatableGroupField as ConfigurableRepeatableGroupField,
  limitTextLength,
  TextLengthCounter,
  VaccinationMatrixField,
} from "@/components/questionnaire/QuestionField";
import {
  buildOptionsByQuestionId,
  parseMultiSelectValue,
  toggleMultiSelectValue,
} from "@/lib/questionnaire/multiSelect";
import { getQuestionOptionLabel, getQuestionOptionValue } from "@/lib/questionnaire/questionOptions";
import { synchronizeSmokingPair } from "@/lib/questionnaire/smokingInput";
import { SelfCheckInQrCode } from "@/components/SelfCheckInQrCode";
import { PatientReferenceSummary } from "@/components/PatientReferenceSummary";
import { validateContactAnswers } from "@/lib/questionnaire/contactValidation";
import { hasDocumentedAnswer } from "@/lib/questionnaire/documentedContent";
import AppTextXmlDownloadButton from "@/components/questionnaire/AppTextXmlDownloadButton";
import InternalDocumentationOutputSelector, {
  type InternalDocumentationOutput,
} from "@/components/questionnaire/InternalDocumentationOutputSelector";
import MedicalRecordNoteCopyButton from "@/components/questionnaire/MedicalRecordNoteCopyButton";
import QuestionnaireAutoDownloadController from "@/components/questionnaire/QuestionnaireAutoDownloadController";
import type { SemanticDocument } from "@/lib/questionnaire/appTextXml";

// ---------------------------------------------------------------------------
// FACHAERZTE Schema (lokaler Spezialfall)
// ---------------------------------------------------------------------------

type FacharztEntry = {
  erkrankung: string;
  bereich: string;
  name: string;
  adresse: string;
  _localId?: string; // Nur für React keys, wird nicht gespeichert
};

function generateLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

const FACHAERZTE_SCHEMA: Array<{
  key: keyof FacharztEntry;
  label: string;
  label_en: string;
  type: "text" | "select" | "textarea";
  required: boolean;
  options?: string[];
  placeholder?: string;
  placeholder_en?: string;
  helperText?: string;
  helperText_en?: string;
}> = [
  {
    key: "erkrankung",
    label: "Erkrankung / Grund der fachärztlichen Behandlung",
    label_en: "Condition / Reason for specialist treatment",
    type: "textarea",
    required: true,
    placeholder: "z.B. Herz-Kreislauf-Probleme, Diabetes",
    placeholder_en: "e.g. Cardiovascular problems, Diabetes",
  },
  {
    key: "bereich",
    label: "Facharztbereich",
    label_en: "Medical specialty",
    type: "select",
    required: true,
    options: [
      "Allgemeinmedizin",
      "Augenheilkunde",
      "Chirurgie",
      "Dermatologie",
      "Gynäkologie",
      "HNO",
      "Innere Medizin",
      "Kardiologie",
      "Neurologie",
      "Orthopädie",
      "Pädiatrie",
      "Psychiatrie / Psychotherapie",
      "Radiologie",
      "Urologie",
      "Sonstiges",
    ],
  },
  {
    key: "name",
    label: "Name des Facharztes oder der Praxis",
    label_en: "Name of the specialist or practice",
    type: "text",
    required: true,
    placeholder: "Dr. Müller / Praxis am Markt",
    placeholder_en: "Dr. Smith / Market Practice",
  },
  {
    key: "adresse",
    label: "Adresse der Praxis",
    label_en: "Address of the practice",
    type: "textarea",
    required: false,
    placeholder: "Straße, PLZ, Ort",
    placeholder_en: "Street, Postcode, City",
    helperText: "Falls bekannt",
    helperText_en: "If known",
  },
];

function getYesNoOptions(options: QuestionDefinition["options"]) {
  const configured = options?.map((option) => ({
    val: getQuestionOptionValue(option),
    labelDe: getQuestionOptionLabel(option),
    labelEn: getQuestionOptionLabel(option),
  }));
  if (
    configured?.length === 2 &&
    configured.every((option) => option.val.trim() && option.labelDe.trim()) &&
    new Set(configured.map((option) => option.val)).size === 2
  ) {
    return configured;
  }
  return [
    { val: "ja", labelDe: "Ja", labelEn: "Yes" },
    { val: "nein", labelDe: "Nein", labelEn: "No" },
  ];
}

function QuestionField({
  question,
  value,
  onChange,
  disabled,
  language,
  hasError,
}: {
  question: QuestionDefinition;
  value: string;
  onChange: (id: string, val: string) => void;
  disabled: boolean;
  language: QuestionnaireLanguage;
  hasError: boolean;
}) {
  const baseStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.4rem 0.6rem",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    background: "var(--input-background)",
    fontSize: "1rem",
    fontFamily: "inherit",
    color: "var(--foreground)",
  };

  // Spezialfall: FACHAERZTE repeatable group
  if (question.id === "FACHAERZTE") {
    return (
      <FachaerzeField
        value={value}
        onChange={(jsonValue) => onChange(question.id, jsonValue)}
        disabled={disabled}
        language={language}
      />
    );
  }

  switch (question.type as QuestionType) {
    case "multi_select":
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "0.25rem", width: "100%", minWidth: 0 }}>
          {(question.options ?? []).map((opt) => {
            const options = question.options ?? [];
            const optionValue = getQuestionOptionValue(opt);
            const selected = parseMultiSelectValue(value, options).includes(optionValue);
            return (
              <button
                key={optionValue}
                type="button"
                disabled={disabled}
                onClick={() => {
                  onChange(question.id, toggleMultiSelectValue(value, optionValue, options));
                }}
                style={{
                  padding: "0.25rem 0.75rem",
                  borderRadius: "var(--radius)",
                  border: "1px solid var(--border)",
                  background: selected ? "var(--primary, #2563eb)" : "var(--background)",
                  color: selected ? "#fff" : "var(--foreground)",
                  fontWeight: selected ? 600 : 400,
                  cursor: disabled ? "not-allowed" : "pointer",
                  opacity: disabled ? 0.6 : 1,
                  fontSize: "0.9rem",
                  maxWidth: "100%",
                  minWidth: 0,
                  whiteSpace: "normal",
                  overflowWrap: "anywhere",
                }}
                data-q-multiselect={`${question.id}:${optionValue}`}
              >
                {getQuestionOptionLabel(opt)}
              </button>
            );
          })}
        </div>
      );
    case "select":
      return (
        <select
          id={question.id}
          value={value}
          onChange={(e) => onChange(question.id, e.target.value)}
          disabled={disabled}
          required={question.required}
          style={{ ...baseStyle }}
        >
          <option value="">
            {language === "en" ? "— please choose —" : "— bitte wählen —"}
          </option>
          {(question.options ?? []).map((opt) => (
            <option key={getQuestionOptionValue(opt)} value={getQuestionOptionValue(opt)}>
              {getQuestionOptionLabel(opt)}
            </option>
          ))}
        </select>
      );
    case "textarea":
      return (
        <><textarea
          id={question.id}
          value={value}
          maxLength={question.maxLength}
          onChange={(e) => onChange(question.id, limitTextLength(e.target.value, question.maxLength))}
          disabled={disabled}
          required={question.required}
          rows={3}
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? `${question.id}-charerror` : undefined}
          style={{ ...baseStyle, resize: "vertical" }}
        /><TextLengthCounter value={value} maxLength={question.maxLength} /></>
      );
    case "date":
      return (
        <input
          type="date"
          id={question.id}
          value={value}
          onChange={(e) => onChange(question.id, e.target.value)}
          disabled={disabled}
          required={question.required}
          style={baseStyle}
        />
      );
    case "month":
      return (
        <input
          type="month"
          id={question.id}
          value={value}
          onChange={(e) => onChange(question.id, e.target.value)}
          disabled={disabled}
          required={question.required}
          style={baseStyle}
        />
      );
    case "yes_no":
      const yesNoOptions = getYesNoOptions(question.options);
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.25rem", width: "100%", minWidth: 0 }}>
          {yesNoOptions.map(({ val, labelDe, labelEn }) => {
            const label = language === "en" ? labelEn : labelDe;
            return (
              <button
                key={val}
                type="button"
                disabled={disabled}
                onClick={() => onChange(question.id, val)}
                style={{
                  padding: "0.25rem 0.75rem",
                  borderRadius: "var(--radius)",
                  border: "1px solid var(--border)",
                  background: value === val ? "var(--primary, #2563eb)" : "var(--background)",
                  color: value === val ? "#fff" : "var(--foreground)",
                  fontWeight: value === val ? 600 : 400,
                  cursor: disabled ? "not-allowed" : "pointer",
                  opacity: disabled ? 0.6 : 1,
                  fontSize: "0.9rem",
                  maxWidth: "100%",
                  minWidth: 0,
                  whiteSpace: "normal",
                  overflowWrap: "anywhere",
                }}
                data-q-yesno={`${question.id}:${val}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      );
    case "confirmation":
      return (
        <label style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
          <input
            type="checkbox"
            id={question.id}
            checked={value === "true"}
            onChange={(event) =>
              onChange(question.id, event.target.checked ? "true" : "")
            }
            disabled={disabled}
            required
            aria-invalid={hasError || undefined}
            style={{ marginTop: "0.2rem" }}
          />
          <span>
            {language === "en"
              ? "I confirm this statement."
              : "Ich bestätige diese Erklärung."}
          </span>
        </label>
      );
    case "repeatable_group":
      if (question.presentation === "vaccination_matrix") {
        return (
          <VaccinationMatrixField
            question={question}
            value={value}
            onChange={(jsonValue) => onChange(question.id, jsonValue)}
            disabled={disabled}
          />
        );
      }
      const GroupField = question.groupSchema?.some((field) => field.disclosureLabel)
        ? ConfigurableRepeatableGroupField
        : RepeatableGroupField;
      return (
        <GroupField
          question={question}
          value={value}
          onChange={(jsonValue) => onChange(question.id, jsonValue)}
          disabled={disabled}
        />
      );
    case "number":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", width: "100%", minWidth: 0 }}>
          <input
            type="number"
            id={question.id}
            value={value}
            onChange={(e) => onChange(question.id, e.target.value)}
            disabled={disabled}
            required={question.required}
            step={question.step ?? "any"}
            min={0}
            style={{ ...baseStyle, flex: "1 1 auto", minWidth: 0 }}
          />
          {question.unit && (
            <span
              style={{ fontSize: "0.9rem", color: "var(--muted-foreground, #6b7280)", whiteSpace: "nowrap" }}
              aria-label={question.unit}
            >
              {question.unit}
            </span>
          )}
        </div>
      );
    default:
      return (
        <><input
          type="text"
          id={question.id}
          value={value}
          maxLength={question.maxLength}
          onChange={(e) => onChange(question.id, limitTextLength(e.target.value, question.maxLength))}
          disabled={disabled}
          required={question.required}
          pattern={ALLOWED_ANSWER_CHARACTERS_HTML_PATTERN}
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? `${question.id}-charerror` : undefined}
          style={baseStyle}
        /><TextLengthCounter value={value} maxLength={question.maxLength} /></>
      );
  }
}

// ---------------------------------------------------------------------------
// Generische Repeatable-Group-Komponente
// ---------------------------------------------------------------------------

type RepeatableEntry = Record<string, string> & { _id?: string };

function RepeatableGroupField({
  question,
  value,
  onChange,
  disabled,
}: {
  question: QuestionDefinition;
  value: string;
  onChange: (jsonValue: string) => void;
  disabled: boolean;
}) {
  const schema: RepeatableGroupFieldDef[] = question.groupSchema ?? [];
  const maxEntries = question.maxEntries ?? 20;

  const [entries, setEntries] = useState<RepeatableEntry[]>(() => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((e) => ({
        ...(typeof e === "object" && e !== null ? (e as Record<string, string>) : {}),
        _id: generateLocalId(),
      }));
    } catch {
      return [];
    }
  });

  const serialize = (list: RepeatableEntry[]) =>
    list.map(({ _id: _, ...rest }) => rest);

  const addEntry = () => {
    if (entries.length >= maxEntries) return;
    const blank: RepeatableEntry = { _id: generateLocalId() };
    for (const f of schema) blank[f.key] = "";
    const next = [...entries, blank];
    setEntries(next);
    onChange(JSON.stringify(serialize(next)));
  };

  const removeEntry = (idx: number) => {
    const next = entries.filter((_, i) => i !== idx);
    setEntries(next);
    onChange(JSON.stringify(serialize(next)));
  };

  const updateField = (idx: number, key: string, val: string) => {
    const next = entries.map((e, i) => {
      if (i !== idx) return e;
      const updated = { ...e, [key]: val };
      // Werte von Feldern löschen, die durch diese Änderung verborgen werden
      for (const f of schema) {
        if (f.conditionalOn === key) {
          const hidden = f.conditionalValues
            ? !f.conditionalValues.includes(updated[key])
            : updated[key] !== f.conditionalValue;
          if (hidden) updated[f.key] = "";
        }
      }
      return updated;
    });
    setEntries(next);
    onChange(JSON.stringify(serialize(next)));
  };

  const baseFieldStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.4rem 0.6rem",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    background: "var(--input-background)",
    fontSize: "1rem",
    fontFamily: "inherit",
    color: "var(--foreground)",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      {entries.map((entry, idx) => (
        <div
          key={entry._id ?? `entry-${idx}`}
          data-rg-entry={idx}
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "1rem",
            background: "var(--card-background, #fafafa)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <strong style={{ fontSize: "0.9rem", color: "var(--foreground)" }}>
              {`Eintrag ${idx + 1}`}
            </strong>
            <button
              type="button"
              onClick={() => removeEntry(idx)}
              disabled={disabled}
              data-rg-remove={idx}
              style={{
                padding: "0.25rem 0.5rem",
                fontSize: "0.85rem",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                background: "var(--destructive, #dc2626)",
                color: "#fff",
                cursor: disabled ? "not-allowed" : "pointer",
                opacity: disabled ? 0.6 : 1,
              }}
            >
              Entfernen
            </button>
          </div>
          {schema.map((field) => {
            // Bedingte Sichtbarkeit innerhalb eines Eintrags
            if (field.conditionalOn) {
              const cv = entry[field.conditionalOn] ?? "";
              const hidden = field.conditionalValues
                ? !field.conditionalValues.includes(cv)
                : cv !== field.conditionalValue;
              if (hidden) return null;
            }
            const fieldVal = entry[field.key] ?? "";

            // Checkbox: Inline-Darstellung mit Label rechts
            if (field.type === "checkbox") {
              return (
                <div
                  key={field.key}
                  style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}
                >
                  <input
                    type="checkbox"
                    id={`${question.id}-${idx}-${field.key}`}
                    checked={fieldVal === "ja"}
                    onChange={(e) => updateField(idx, field.key, e.target.checked ? "ja" : "")}
                    disabled={disabled}
                    data-rg-field={`${idx}:${field.key}`}
                  />
                  <label
                    htmlFor={`${question.id}-${idx}-${field.key}`}
                    style={{ fontSize: "0.9rem", cursor: disabled ? "not-allowed" : "pointer" }}
                  >
                    {field.label}
                  </label>
                </div>
              );
            }

            const FieldContainer = field.type === "yes_no" || field.type === "multi_select" ? "div" : "label";

            return (
              <FieldContainer
                key={field.key}
                style={{ display: "block", marginBottom: "0.5rem" }}
              >
                <span
                  style={{
                    display: "block",
                    fontWeight: 500,
                    marginBottom: "0.25rem",
                    fontSize: "0.9rem",
                  }}
                >
                  {field.label}
                  {field.required && (
                    <span
                      style={{ color: "var(--destructive, #dc2626)", marginLeft: "0.25rem" }}
                    >
                      *
                    </span>
                  )}
                </span>
                {field.type === "select" ? (
                  <select
                    value={fieldVal}
                    onChange={(e) => updateField(idx, field.key, e.target.value)}
                    disabled={disabled}
                    style={baseFieldStyle}
                    data-rg-field={`${idx}:${field.key}`}
                  >
                    <option value="">— bitte wählen —</option>
                    {(field.options ?? []).map((opt) => (
                      <option key={getQuestionOptionValue(opt)} value={getQuestionOptionValue(opt)}>
                        {getQuestionOptionLabel(opt)}
                      </option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <><textarea
                    value={fieldVal}
                    maxLength={field.maxLength}
                    onChange={(e) => updateField(idx, field.key, limitTextLength(e.target.value, field.maxLength))}
                    disabled={disabled}
                    rows={2}
                    style={{ ...baseFieldStyle, resize: "vertical" }}
                    data-rg-field={`${idx}:${field.key}`}
                  /><TextLengthCounter value={fieldVal} maxLength={field.maxLength} /></>
                ) : field.type === "yes_no" ? (
                  <div
                    style={{ display: "flex", gap: "0.5rem", marginTop: "0.25rem" }}
                    data-rg-field={`${idx}:${field.key}`}
                    role="group"
                    aria-label={field.label}
                  >
                    {getYesNoOptions(field.options).map(({ val, labelDe }) => (
                      <button
                        key={val}
                        type="button"
                        disabled={disabled}
                        onClick={() => updateField(idx, field.key, val)}
                        data-rg-yesno={`${idx}:${field.key}:${val}`}
                        style={{
                          padding: "0.25rem 0.75rem",
                          borderRadius: "var(--radius)",
                          border: "1px solid var(--border)",
                          background:
                            fieldVal === val
                              ? "var(--primary, #2563eb)"
                              : "var(--background)",
                          color: fieldVal === val ? "#fff" : "var(--foreground)",
                          fontWeight: fieldVal === val ? 600 : 400,
                          cursor: disabled ? "not-allowed" : "pointer",
                          opacity: disabled ? 0.6 : 1,
                          fontSize: "0.9rem",
                        }}
                      >
                        {labelDe}
                      </button>
                    ))}
                  </div>
                ) : field.type === "multi_select" ? (
                  <div
                    style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "0.25rem" }}
                    data-rg-field={`${idx}:${field.key}`}
                    role="group"
                    aria-label={field.label}
                  >
                    {(field.options ?? []).map((opt) => {
                      const optionValue = getQuestionOptionValue(opt);
                      const options = (field.options ?? []).map(getQuestionOptionValue);
                      const selected = parseMultiSelectValue(fieldVal, options).includes(optionValue);
                      return (
                        <button
                          key={optionValue}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            updateField(idx, field.key, toggleMultiSelectValue(fieldVal, optionValue, options));
                          }}
                          data-rg-multiselect={`${idx}:${field.key}:${optionValue}`}
                          style={{
                            padding: "0.25rem 0.75rem",
                            borderRadius: "var(--radius)",
                            border: "1px solid var(--border)",
                            background: selected ? "var(--primary, #2563eb)" : "var(--background)",
                            color: selected ? "#fff" : "var(--foreground)",
                            fontWeight: selected ? 600 : 400,
                            cursor: disabled ? "not-allowed" : "pointer",
                            opacity: disabled ? 0.6 : 1,
                            fontSize: "0.9rem",
                          }}
                        >
                          {getQuestionOptionLabel(opt)}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <><input
                    type="text"
                    value={fieldVal}
                    maxLength={field.maxLength}
                    onChange={(e) => updateField(idx, field.key, limitTextLength(e.target.value, field.maxLength))}
                    disabled={disabled}
                    pattern={ALLOWED_ANSWER_CHARACTERS_HTML_PATTERN}
                    style={baseFieldStyle}
                    data-rg-field={`${idx}:${field.key}`}
                  /><TextLengthCounter value={fieldVal} maxLength={field.maxLength} /></>
                )}
                {field.helperText && (
                  <span
                    style={{
                      display: "block",
                      fontSize: "0.8rem",
                      color: "var(--muted-foreground, #6b7280)",
                      marginTop: "0.25rem",
                    }}
                  >
                    {field.helperText}
                  </span>
                )}
              </FieldContainer>
            );
          })}
        </div>
      ))}
      {entries.length < maxEntries && (
        <button
          type="button"
          onClick={addEntry}
          disabled={disabled}
          data-rg-add={question.id}
          style={{
            padding: "0.5rem 1rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--secondary, #f1f5f9)",
            color: "var(--foreground)",
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.6 : 1,
            fontSize: "0.9rem",
            fontWeight: 500,
          }}
        >
          {question.addEntryLabel ?? "+ Weiteren Eintrag hinzufügen"}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// FACHAERZTE Repeatable Field (lokaler Spezialfall)
// ---------------------------------------------------------------------------

function FachaerzeField({
  value,
  onChange,
  disabled,
  language,
}: {
  value: string;
  onChange: (jsonValue: string) => void;
  disabled: boolean;
  language: QuestionnaireLanguage;
}) {
  // Lokaler State für Einträge mit stabilen _localId für React keys
  // Initialisiert nur beim ersten Render aus value prop
  const [entries, setEntries] = useState<FacharztEntry[]>(() => {
    if (!value || value === "") return [];
    try {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) return [];
      // Füge _localId hinzu beim initialen Laden
      return parsed.map((entry) => ({
        ...entry,
        _localId: generateLocalId(),
      }));
    } catch {
      return [];
    }
  });

  // Entfernt _localId vor dem Speichern (nur Datenfelder bleiben)
  const cleanEntries = (entries: FacharztEntry[]) => {
    return entries.map(({ erkrankung, bereich, name, adresse }) => ({
      erkrankung,
      bereich,
      name,
      adresse,
    }));
  };

  const addEntry = () => {
    if (entries.length >= 10) return;
    const newEntries = [
      ...entries,
      { erkrankung: "", bereich: "", name: "", adresse: "", _localId: generateLocalId() },
    ];
    setEntries(newEntries);
    onChange(JSON.stringify(cleanEntries(newEntries)));
  };

  const removeEntry = (index: number) => {
    const newEntries = entries.filter((_, i) => i !== index);
    setEntries(newEntries);
    onChange(JSON.stringify(cleanEntries(newEntries)));
  };

  const updateEntry = (index: number, key: keyof FacharztEntry, val: string) => {
    const newEntries = [...entries];
    newEntries[index] = { ...newEntries[index], [key]: val };
    setEntries(newEntries);
    onChange(JSON.stringify(cleanEntries(newEntries)));
  };

  const getLabel = (field: typeof FACHAERZTE_SCHEMA[number]): string => {
    return language === "en" && field.label_en ? field.label_en : field.label;
  };

  const getPlaceholder = (field: typeof FACHAERZTE_SCHEMA[number]): string | undefined => {
    return language === "en" && field.placeholder_en ? field.placeholder_en : field.placeholder;
  };

  const baseStyle: React.CSSProperties = {
    width: "100%",
    padding: "0.4rem 0.6rem",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    background: "var(--input-background)",
    fontSize: "1rem",
    fontFamily: "inherit",
    color: "var(--foreground)",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      {entries.map((entry, idx) => (
        <div
          key={entry._localId || `fachaerzte-${idx}`}
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            padding: "1rem",
            background: "var(--card-background, #fafafa)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <strong style={{ fontSize: "0.9rem", color: "var(--foreground)" }}>
              {language === "en" ? `Specialist ${idx + 1}` : `Eintrag ${idx + 1}`}
            </strong>
            <button
              type="button"
              onClick={() => removeEntry(idx)}
              disabled={disabled}
              style={{
                padding: "0.25rem 0.5rem",
                fontSize: "0.85rem",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius)",
                background: "var(--destructive, #dc2626)",
                color: "#fff",
                cursor: disabled ? "not-allowed" : "pointer",
                opacity: disabled ? 0.6 : 1,
              }}
            >
              {language === "en" ? "Remove" : "Entfernen"}
            </button>
          </div>
          {FACHAERZTE_SCHEMA.map((field) => (
            <label
              key={field.key}
              style={{ display: "block", marginBottom: "0.5rem" }}
            >
              <span style={{ display: "block", fontWeight: 500, marginBottom: "0.25rem", fontSize: "0.9rem" }}>
                {getLabel(field)}
                {field.required && (
                  <span style={{ color: "var(--destructive, #dc2626)", marginLeft: "0.25rem" }}>*</span>
                )}
              </span>
              {field.type === "select" ? (
                <select
                  value={entry[field.key]}
                  onChange={(e) => updateEntry(idx, field.key, e.target.value)}
                  disabled={disabled}
                  style={baseStyle}
                >
                  <option value="">
                    {language === "en" ? "— please choose —" : "— bitte wählen —"}
                  </option>
                  {field.options?.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : field.type === "textarea" ? (
                <textarea
                  value={entry[field.key]}
                  onChange={(e) => updateEntry(idx, field.key, e.target.value)}
                  disabled={disabled}
                  rows={2}
                  placeholder={getPlaceholder(field)}
                  style={{ ...baseStyle, resize: "vertical" }}
                />
              ) : (
                <input
                  type="text"
                  value={entry[field.key]}
                  onChange={(e) => updateEntry(idx, field.key, e.target.value)}
                  disabled={disabled}
                  placeholder={getPlaceholder(field)}
                  style={baseStyle}
                />
              )}
              {field.helperText && (
                <span style={{ display: "block", fontSize: "0.8rem", color: "var(--muted-foreground, #6b7280)", marginTop: "0.25rem" }}>
                  {language === "en" && field.helperText_en ? field.helperText_en : field.helperText}
                </span>
              )}
            </label>
          ))}
        </div>
      ))}
      {entries.length < 10 && (
        <button
          type="button"
          onClick={addEntry}
          disabled={disabled}
          style={{
            padding: "0.5rem 1rem",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            background: "var(--secondary, #f1f5f9)",
            color: "var(--foreground)",
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.6 : 1,
            fontSize: "0.9rem",
            fontWeight: 500,
          }}
        >
          {language === "en"
            ? "+ Add another specialist"
            : "+ Weiteren Facharzt hinzufügen"}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hilfsfunktion: einzelnes Frage-<li>-Element (gemeinsam für Legacy + Phase 4)
// ---------------------------------------------------------------------------

function renderQuestionLi(
  q: QuestionDefinition,
  values: Record<string, string>,
  fieldHasCharError: Record<string, boolean>,
  handleChange: (id: string, val: string) => void,
  saving: boolean,
  language: QuestionnaireLanguage,
  charErrorMessage: string,
  t: { requiredAriaSuffix: string },
  isGate: boolean,
  hasMissingRequired: boolean,
  hasServerValidationError: boolean,
  derivedValues: DerivedValues,
  useChoiceButtonSelect: boolean,
) {
  const gateStyle: React.CSSProperties = isGate
    ? {
        marginTop: "1.5rem",
        background: "#f5f5f5",
        borderColor: "#c8cdd4",
      }
    : {};
  const requiredErrStyle: React.CSSProperties = hasMissingRequired || hasServerValidationError
    ? { borderColor: "var(--destructive, #dc2626)" }
    : {};

  return (
    <li
      key={q.id}
      data-q-question={q.id}
      data-q-invalid={hasServerValidationError || undefined}
      data-q-gate={isGate || undefined}
      className="card"
      style={{ marginBottom: "0.75rem", minWidth: 0, ...gateStyle, ...requiredErrStyle }}
    >
      {q.documentationText ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{q.documentationText}</p> : <label
        htmlFor={q.id}
        style={{ display: "block", fontWeight: 500, marginBottom: "0.4rem" }}
      >
        {q.text}
        {q.required && (
          <>
            <span aria-hidden="true" style={{ color: "var(--destructive)", marginLeft: "0.25rem" }}>
              *
            </span>
            <span className="sr-only">{t.requiredAriaSuffix}</span>
          </>
        )}
      </label>}
      {q.documentationText ? null : useChoiceButtonSelect && q.type === "select" ? (
        <ChoiceButtonQuestionField
          question={q}
          value={values[q.id] ?? ""}
          onChange={handleChange}
          disabled={saving}
          language={language}
          hasError={fieldHasCharError[q.id] === true}
        />
      ) : <QuestionField
        question={q}
        value={values[q.id] ?? ""}
        onChange={handleChange}
        disabled={saving}
        language={language}
        hasError={fieldHasCharError[q.id] === true}
      />}
      {q.id === "HEALTH_CHECK_WEIGHT_KG" && derivedValues.BMI !== undefined ? (
        <p data-q-derived="BMI" style={{ margin: "0.4rem 0 0", fontSize: "0.9rem" }}>
          {buildDerivedValueLines({ BMI: derivedValues.BMI })[0]}
        </p>
      ) : null}
      {hasMissingRequired && (
        <p
          data-q-requirederror={q.id}
          className="text-error"
          role="alert"
          aria-live="polite"
          style={{ margin: "0.25rem 0 0", fontSize: "0.85rem" }}
        >
          {language === "de" ? "Dieses Feld ist erforderlich." : "This field is required."}
        </p>
      )}
      {hasServerValidationError && (
        <p
          data-q-validationerror={q.id}
          className="text-error"
          role="alert"
          aria-live="polite"
          style={{ margin: "0.25rem 0 0", fontSize: "0.85rem" }}
        >
          {q.id === "VACCINATION_REVIEW_ITEMS"
            ? language === "de"
              ? "Bitte prüfen Sie die bearbeiteten Impfungen auf einen gültigen Impfstatus."
              : "Please check edited vaccinations for a valid vaccination status."
            : language === "de"
              ? "Bitte dieses Feld prüfen."
              : "Please check this field."}
        </p>
      )}
      {fieldHasCharError[q.id] && (
        <p
          id={`${q.id}-charerror`}
          data-q-charerror={q.id}
          className="text-error"
          role="alert"
          aria-live="polite"
          style={{ margin: "0.25rem 0 0", fontSize: "0.85rem" }}
        >
          {charErrorMessage}
        </p>
      )}
      {q.helperText && (
        <p
          style={{ margin: "0.25rem 0 0", fontSize: "0.85rem", color: "var(--muted-foreground, #6b7280)" }}
          data-q-helper={q.id}
        >
          {q.helperText}
        </p>
      )}
    </li>
  );
}

/**
 * Client-Komponente für /q/[token].
 *
 * Wichtig: Patient-Intro und Praxis-Signatur werden bewusst innerhalb
 * dieser Client-Komponente gerendert (und nicht von der Server-Page),
 * damit sie nach erfolgreichem Absenden gemeinsam mit dem Formular
 * verschwinden. Im `submitted`-Branch gibt die Komponente ausschließlich
 * die Bestätigungsnachricht zurück. Status `completed`/`expired` werden
 * bereits in der Server-Page abgefangen und rendern diese Komponente
 * gar nicht erst.
 */
// Lokalisierte UI-Strings für die Patientensicht (außerhalb des Frage-Katalogs).
// Bewusst inline statt i18n-Library, um den minimalen Scope zu wahren.
const UI_STRINGS = {
  de: {
    requiredAriaSuffix: " (Pflichtfeld)",
    noQuestions: "Keine Fragen vorhanden.",
    submit: "Absenden",
    submitting: "Wird übermittelt…",
    completedTitle: "Fragebogen abgeschlossen",
    completedThanks: "Vielen Dank.",
    submitError:
      "Angaben konnten nicht übermittelt werden. Bitte versuchen Sie es erneut.",
  },
  en: {
    requiredAriaSuffix: " (required)",
    noQuestions: "No questions available.",
    submit: "Submit",
    submitting: "Submitting…",
    completedTitle: "Questionnaire completed",
    completedThanks: "Thank you.",
    submitError:
      "Your information could not be submitted. Please try again.",
  },
} as const;

export function QuestionnaireFormClient({
  token,
  submitEndpoint,
  questions,
  conditionalRules,
  frozenBlocks,
  introText,
  introTitle,
  practiceSignature,
  language = "de",
  context = "patient",
  source,
  inquirySessionId,
  patientReference,
  selfCheckInQrReference,
  kioskRestartPath = "/questionnaire-kiosk/direct",
  kioskHandoffPath,
  publicHandoffPath,
  internalWorkflowId,
  autoDownloadSessionId,
  hideManualExports = false,
}: {
  token: string;
  submitEndpoint?: string;
  questions: QuestionDefinition[];
  conditionalRules?: ConditionalRule[] | null;
  /** Phase 4: eingefrorene Blockstruktur für blockbewusstes Rendering. */
  frozenBlocks?: FrozenBlock[] | null;
  introText?: string | null;
  introTitle?: string | null;
  practiceSignature?: string | null;
  language?: QuestionnaireLanguage;
  context?: string;
  source?: string | null;
  inquirySessionId?: string | null;
  patientReference?: string | null;
  selfCheckInQrReference?: string | null;
  kioskRestartPath?: string;
  kioskHandoffPath?: string;
  publicHandoffPath?: string;
  internalWorkflowId?: string | null;
  autoDownloadSessionId?: string;
  hideManualExports?: boolean;
}) {
  const t = UI_STRINGS[language];
  const charErrorMessage = answerCharactersErrorMessage(language);

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const q of questions) {
      init[q.id] = "";
    }
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [medicalRecordSummary, setMedicalRecordSummary] = useState<{
    status: "text" | "none" | "empty" | "unconfigured";
    text: string;
  } | null>(null);
  const [xmlExport, setXmlExport] = useState<{
    noteText: string;
    filename: string;
    semanticDocument: SemanticDocument | null;
    outputVariants?: InternalDocumentationOutput[];
  } | null>(null);
  const [missingRequiredIds, setMissingRequiredIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [serverInvalidQuestionIds, setServerInvalidQuestionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const patientCopyEmailTouched = useRef(false);

  useEffect(() => {
    if (source !== "kiosk_direct") return;
    const reloadRestoredPage = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", reloadRestoredPage);
    return () => window.removeEventListener("pageshow", reloadRestoredPage);
  }, [source]);

  useEffect(() => {
    const firstInvalidId = [...serverInvalidQuestionIds][0];
    if (!firstInvalidId) return;
    const questionElement = [...document.querySelectorAll<HTMLElement>("[data-q-question]")]
      .find((element) => element.dataset.qQuestion === firstInvalidId);
    if (!questionElement) return;
    questionElement.scrollIntoView?.({ behavior: "smooth", block: "center" });
    questionElement.querySelector<HTMLElement>(
      "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])",
    )?.focus({ preventScroll: true });
  }, [serverInvalidQuestionIds]);

  // Phase 5: Derived Values aus aktuellem Antwort-State live berechnen
  const derivedValues = useMemo(
    () => computeAllDerivedValues(values),
    [values],
  );

  // Gate-Fragen: explizite Hauptpfad-Fragen aus zentraler Konstante
  const gateQuestionIds = MAIN_GATE_QUESTION_IDS;

  // Sichtbare Blöcke (Phase 4: nur bei frozen_blocks-Sessions)
  const visibleBlockIds = useMemo(() => {
    if (!frozenBlocks) return null;
    return computeVisibleBlockIds(
      conditionalRules ?? [],
      frozenBlocks,
      values,
      derivedValues,
    );
  }, [frozenBlocks, conditionalRules, values, derivedValues]);

  const optionsByQuestionId = useMemo(() => {
    return buildOptionsByQuestionId([
      ...questions,
      ...(frozenBlocks ?? []).flatMap((block) => block.questions),
    ]);
  }, [questions, frozenBlocks]);

  // Sichtbare Fragen: Conditional-Logic-Engine filtert anhand aktueller Antworten.
  // Wenn keine Regeln vorhanden sind, sind alle Fragen sichtbar (Rückwärtskompatibilität).
  const visibleQuestions = useMemo(() => {
    if (frozenBlocks && visibleBlockIds) {
      // Phase 4: Nur Fragen aus sichtbaren Blöcken, zusätzlich durch showQuestion gefiltert
      const result: QuestionDefinition[] = [];
      for (const block of frozenBlocks) {
        if (!visibleBlockIds.has(block.id)) continue;
        const blockQIds = block.questions.map((q) => q.id);
        const visibleQIds = computeVisibleQuestionIds(
          conditionalRules ?? [],
          blockQIds,
          values,
          derivedValues,
          optionsByQuestionId,
        );
        result.push(...block.questions.filter((q) => visibleQIds.has(q.id)));
      }
      return result;
    }
    // Legacy-Pfad
    if (!conditionalRules || conditionalRules.length === 0) return questions;
    const visibleIds = computeVisibleQuestionIds(
      conditionalRules,
      questions.map((q) => q.id),
      values,
      derivedValues,
      optionsByQuestionId,
    );
    return questions.filter((q) => visibleIds.has(q.id));
  }, [frozenBlocks, visibleBlockIds, conditionalRules, questions, values, derivedValues, optionsByQuestionId]);


  // Per-Frage Live-Charactervalidierung. Gibt true zurück, wenn der aktuelle
  // Wert ungültige (nicht-lateinische) Zeichen enthält. Auswahl-/Datums-/
  // Yes-No-Felder werden vom gemeinsamen Validator nicht als Freitext geprüft.
  const fieldHasCharError = useMemo(() => {
    const map: Record<string, boolean> = {};
    const definitions = new Map(visibleQuestions.map((question) => [question.id, question]));
    for (const q of visibleQuestions) {
      const v = values[q.id] ?? "";
      map[q.id] = !validateAnswerCharacters({ [q.id]: v }, [q], definitions).ok;
    }
    return map;
  }, [values, visibleQuestions]);

  const hasAnyCharError = Object.values(fieldHasCharError).some(Boolean);
  const useChoiceButtonSelect = internalWorkflowId === null &&
    frozenBlocks !== null &&
    frozenBlocks !== undefined &&
    frozenBlocks.length > 0 &&
    frozenBlocks.every((block) => block.outputSemantics === "documented-content-v1");

  function handleChange(id: string, val: string) {
    if (id === "PATIENT_COPY_EMAIL") patientCopyEmailTouched.current = true;
    setValues((prev) => synchronizeSmokingPair(id, val, prev));
    if (id === "CONTACT_EMAIL" && !patientCopyEmailTouched.current &&
        questions.some((question) => question.id === "PATIENT_COPY_EMAIL")) {
      setValues((prev) => ({ ...prev, PATIENT_COPY_EMAIL: val }));
    }
    if (missingRequiredIds.has(id)) {
      setMissingRequiredIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    if (serverInvalidQuestionIds.has(id)) {
      setServerInvalidQuestionIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function handleSubmit() {
    setError(null);
    setServerInvalidQuestionIds(new Set());

    // Beim Absenden nur Antworten sichtbarer Fragen mitsenden.
    // Antworten unsichtbarer Fragen (wegen Conditional Logic) werden nicht übermittelt.
    const visibleIds = new Set(visibleQuestions.map((q) => q.id));
    const answersToSend = Object.fromEntries(
      Object.entries(values).filter(([id]) => visibleIds.has(id)),
    );

    // Required-Validierung: nur sichtbare Pflichtfelder prüfen
    const missing = visibleQuestions.filter(
      (q) =>
        q.required &&
        (q.type === "confirmation"
          ? answersToSend[q.id] !== "true"
          : !hasDocumentedAnswer(q, answersToSend)),
    );
    if (missing.length > 0) {
      setMissingRequiredIds(new Set(missing.map((q) => q.id)));
      setError(
        language === "de"
          ? "Bitte alle markierten Pflichtfelder ausfüllen (*)."
          : "Please fill in all required fields (*).",
      );
      return;
    }
    setMissingRequiredIds(new Set());

    const contactErrors = validateContactAnswers(answersToSend, visibleQuestions);
    if (contactErrors.length > 0) {
      setMissingRequiredIds(new Set(contactErrors.map((error) => error.questionId)));
      setError(contactErrors[0].message);
      return;
    }

    // Clientseitige Validierung der Freitext-Antworten gegen erlaubte Zeichen.
    // Block submit, falls verletzt — Server validiert zusätzlich (Bypass-Schutz).
    const visibleDefinitions = new Map(visibleQuestions.map((question) => [question.id, question]));
    const charCheck = validateAnswerCharacters(answersToSend, visibleQuestions, visibleDefinitions);
    if (!charCheck.ok) {
      setError(charErrorMessage);
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(submitEndpoint ?? `/api/q/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answersToSend }),
      });

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        noteText?: string;
        xmlFilename?: string | null;
        semanticDocument?: SemanticDocument | null;
        outputVariants?: InternalDocumentationOutput[];
        medicalRecordSummary?: { status: "text" | "none" | "empty" | "unconfigured"; text: string };
        sessionId?: string;
        inquiry_session_id?: string | null;
        invalidQuestionIds?: string[];
      } | null;

      if (!response.ok) {
        // Fehlermeldungen vom Server sind aktuell deutsch; wir verwenden
        // sie nur, wenn die Patient:in deutsch ausgewählt hat. Sonst
        // einheitlich englischer Fallback.
        const serverError = data?.error ?? null;
        const visibleQuestionIds = new Set(visibleQuestions.map((question) => question.id));
        setServerInvalidQuestionIds(new Set(
          (data?.invalidQuestionIds ?? []).filter(
            (questionId): questionId is string =>
              typeof questionId === "string" && visibleQuestionIds.has(questionId),
          ),
        ));
        setError(language === "de" && serverError ? serverError : t.submitError);
        return;
      }

      if (data?.medicalRecordSummary) {
        setMedicalRecordSummary(data.medicalRecordSummary);
      } else if (data?.xmlFilename && (data.noteText || data.outputVariants?.length)) {
        setXmlExport({
          noteText: data.noteText ?? "",
          filename: data.xmlFilename,
          semanticDocument: data.semanticDocument ?? null,
          ...(data.outputVariants?.length ? { outputVariants: data.outputVariants } : {}),
        });
      }
      if (kioskHandoffPath) {
        window.location.replace(kioskHandoffPath);
        return;
      }
      if (publicHandoffPath) {
        window.location.replace(publicHandoffPath);
        return;
      }
      setSubmitted(true);
    } catch {
      setError(t.submitError);
    } finally {
      setSaving(false);
    }
  }

  if (submitted) {
    return (
      <section data-q-submitted style={{ marginTop: "1.5rem" }}>
        {autoDownloadSessionId ? (
          <QuestionnaireAutoDownloadController sessionId={autoDownloadSessionId} />
        ) : null}
        {medicalRecordSummary || !xmlExport || hideManualExports ? <h2>{t.completedTitle}</h2> : null}
        <p>{t.completedThanks}</p>
        {medicalRecordSummary && <section data-q-medical-record-summary style={{ display: "grid", gap: "0.4rem", marginTop: "0.75rem" }}>
          <h3 style={{ margin: 0 }}>Krankenblatt-Kurzfassung</h3>
          {medicalRecordSummary.status === "text" && medicalRecordSummary.text.trim() ? <>
            <pre data-q-medical-record-text style={{ whiteSpace: "pre-wrap", font: "inherit", margin: 0 }}>
              {medicalRecordSummary.text}
            </pre>
            <MedicalRecordNoteCopyButton
              sessionId={`${token}-krankenblatt`}
              noteText={medicalRecordSummary.text}
            />
          </> : <p data-q-medical-record-empty style={{ margin: 0 }}>
            {medicalRecordSummary.status === "unconfigured"
              ? "Für diese Vorlage ist keine Krankenblatt-Kurzfassung konfiguriert."
              : medicalRecordSummary.status === "none"
                ? "Die Krankenblatt-Kurzfassung ist für diese Antwort bewusst nicht relevant."
              : "Für diese Antworten ist keine Krankenblatt-Kurzfassung verfügbar; die Angaben wurden gespeichert."}
          </p>}
        </section>}
        {selfCheckInQrReference ? (
          <SelfCheckInQrCode reference={selfCheckInQrReference} />
        ) : null}
        <PatientReferenceSummary reference={patientReference} />
        {xmlExport && !hideManualExports ? (
          xmlExport.outputVariants?.length ? (
            <InternalDocumentationOutputSelector
              outputs={xmlExport.outputVariants}
              sessionId={token}
              filename={xmlExport.filename}
            />
          ) : (
            <AppTextXmlDownloadButton
              noteText={xmlExport.noteText}
              filename={xmlExport.filename}
              label="XML für Word herunterladen"
              sessionId={token}
              semanticDocument={xmlExport.semanticDocument}
            />
          )
        ) : null}
        {source === "kiosk_direct" ? (
          <button
            type="button"
            data-q-kiosk-next={kioskRestartPath}
            onClick={() => window.location.replace(kioskRestartPath)}
            style={{ marginTop: "1.25rem" }}
          >
            Nächsten Fragebogen starten
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <>
      {introTitle ? (
        <p data-application-intro-title style={{ fontWeight: 600, marginBottom: "0.25rem" }}>
          {introTitle}
        </p>
      ) : null}
      {introText ? (
        <p data-patient-intro style={{ whiteSpace: "pre-line", marginBottom: "0.5rem" }}>
          {introText}
        </p>
      ) : null}
      {practiceSignature ? (
        <p
          data-practice-signature
          style={{ whiteSpace: "pre-wrap", marginBottom: "1rem" }}
        >
          {practiceSignature}
        </p>
      ) : null}
      {(() => {
        const formDiv = (
          <div style={{ minWidth: 0, maxWidth: "100%" }}>
          {visibleQuestions.length === 0 ? (
          <p>{t.noQuestions}</p>
        ) : frozenBlocks && visibleBlockIds ? (
          // Phase 4: blockbewusstes Rendering mit <section data-q-block> je Block
          <>
            {frozenBlocks
              .filter((block) => visibleBlockIds.has(block.id))
              .map((block) => {
                const blockQSet = new Set(block.questions.map((q) => q.id));
                const blockVisible = visibleQuestions.filter((q) => blockQSet.has(q.id));
                if (blockVisible.length === 0) return null;
                return (
                  <section key={block.id} data-q-block={block.id}>
                    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                      {blockVisible.map((q) => renderQuestionLi(q, values, fieldHasCharError, handleChange, saving, language, charErrorMessage, t, gateQuestionIds.has(q.id), missingRequiredIds.has(q.id), serverInvalidQuestionIds.has(q.id), derivedValues, useChoiceButtonSelect))}
                    </ul>
                  </section>
                );
              })}
          </>
        ) : (
          // Legacy-Pfad: flache Liste
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {visibleQuestions.map((q) => renderQuestionLi(q, values, fieldHasCharError, handleChange, saving, language, charErrorMessage, t, gateQuestionIds.has(q.id), missingRequiredIds.has(q.id), serverInvalidQuestionIds.has(q.id), derivedValues, useChoiceButtonSelect))}
          </ul>
        )}
        {error ? (
          <p className="text-error" role="alert" aria-live="polite">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="btn-primary"
          data-q-submit
          onClick={() => void handleSubmit()}
          disabled={saving || hasAnyCharError}
          style={{ marginTop: "1rem" }}
        >
          {saving ? t.submitting : t.submit}
        </button>
        </div>
        );
        return context === "office" || source === "kiosk_direct" ? formDiv : (
          <PersonalLinkNotice language={language}>{formDiv}</PersonalLinkNotice>
        );
      })()}
    </>
  );
}
