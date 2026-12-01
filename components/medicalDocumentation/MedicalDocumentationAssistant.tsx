"use client";

import { useMemo, useState } from "react";
import { QuestionField } from "@/components/questionnaire/QuestionField";
import MedicalRecordNoteCopyButton from "@/components/questionnaire/MedicalRecordNoteCopyButton";
import AbdominalRegionSelector from "@/components/medicalDocumentation/AbdominalRegionSelector";
import MedicalAnatomySelector from "@/components/medicalDocumentation/MedicalAnatomySelector";
import { parseMultiSelectValue } from "@/lib/questionnaire/multiSelect";
import {
  computeVisibleMedicalFieldIds,
  isMedicalFieldRequired,
  parseMedicalRepeatableAnswer,
} from "@/lib/medicalDocumentation/conditions";
import { medicalFieldToQuestionDefinition } from "@/lib/medicalDocumentation/adaptQuestionDefinition";
import { MEDICAL_QUICK_FINDING_PROFILES } from "@/lib/medicalDocumentation/quickFindings";
import {
  combineMedicalOutputSlots,
  generateMedicalDocumentation,
} from "@/lib/medicalDocumentation/render";
import { validateMedicalAnswers } from "@/lib/medicalDocumentation/validateAnswers";
import type {
  MedicalAnswers,
  MedicalCatalog,
  MedicalCategory,
  MedicalField,
  MedicalModule,
  MedicalOutputSlot,
  MedicalScalarField,
} from "@/lib/medicalDocumentation/types";

const fieldStyle: React.CSSProperties = {
  width: "100%",
  padding: "0.4rem 0.6rem",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius)",
  background: "var(--input-background)",
  color: "var(--foreground)",
  font: "inherit",
};

function categoryAncestors(
  category: MedicalCategory | undefined,
  categoriesById: ReadonlyMap<string, MedicalCategory>,
): MedicalCategory[] {
  if (!category) return [];
  return [...categoryAncestors(
    category.parentId ? categoriesById.get(category.parentId) : undefined,
    categoriesById,
  ), category];
}

function parseRows(raw: string | undefined) {
  return parseMedicalRepeatableAnswer(raw);
}

function MedicalScalarInput({
  field,
  value,
  required,
  onChange,
}: {
  field: MedicalScalarField;
  value: string;
  required: boolean;
  onChange: (value: string) => void;
}) {
  if (field.type === "number") {
    return (
      <label htmlFor={field.id} style={{ display: "grid", gap: "0.3rem" }}>
        <span>{field.label}{required ? " *" : ""}</span>
        <span style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <input
            id={field.id}
            type="number"
            value={value}
            min={field.min}
            max={field.max}
            step={field.step ?? "any"}
            required={required}
            onChange={(event) => onChange(event.target.value)}
            style={fieldStyle}
          />
          {field.unit ? <span>{field.unit}</span> : null}
        </span>
        {field.helperText ? <span className="text-muted text-small">{field.helperText}</span> : null}
      </label>
    );
  }
  const question = medicalFieldToQuestionDefinition(field, required);
  const handleChange = (nextValue: string) => {
    if (field.type !== "multi_select" || !field.exclusiveOptions?.length) {
      onChange(nextValue);
      return;
    }
    const selected = parseMultiSelectValue(
      nextValue,
      (field.options ?? []).map(({ id, label }) => ({ value: id, label })),
    );
    const exclusive = selected.filter((item) => field.exclusiveOptions?.includes(item));
    onChange(exclusive.length > 0 ? exclusive.join(", ") : nextValue);
  };
  return (
    <fieldset style={{ display: "grid", gap: "0.3rem", border: 0, padding: 0, margin: 0 }}>
      <legend>{field.label}{required ? " *" : ""}</legend>
      {field.helperText ? <p className="text-muted text-small" style={{ margin: 0 }}>{field.helperText}</p> : null}
      <QuestionField
        question={question}
        value={value}
        onChange={(_id, next) => handleChange(next)}
        disabled={false}
        language="de"
        hasError={false}
      />
    </fieldset>
  );
}

function RepeatableFieldEditor({
  field,
  value,
  onChange,
}: {
  field: Extract<MedicalField, { type: "repeatable_group" }>;
  value: string;
  onChange: (value: string) => void;
}) {
  const rows = parseRows(value);
  const maxEntries = field.maxEntries ?? 20;

  function updateRow(index: number, row: MedicalAnswers) {
    onChange(JSON.stringify(rows.map((entry, rowIndex) => rowIndex === index ? row : entry)));
  }

  return (
    <fieldset style={{ display: "grid", gap: "0.75rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.75rem" }}>
      <legend>{field.label}</legend>
      {field.helperText ? <p className="text-muted text-small" style={{ margin: 0 }}>{field.helperText}</p> : null}
      {rows.map((row, index) => {
        const visible = computeVisibleMedicalFieldIds(field.fields, row);
        return (
          <section key={`${field.id}-${index}`} aria-label={`${field.label}, Eintrag ${index + 1}`} style={{ display: "grid", gap: "0.75rem" }}>
            {field.fields.filter((child) => visible.has(child.id)).map((child) => (
              <div key={child.id} style={{ display: "grid", gap: "0.5rem" }}>
                <MedicalScalarInput
                  field={child}
                  value={row[child.id] ?? ""}
                  required={isMedicalFieldRequired(child, row, visible, field.fields)}
                  onChange={(next) => updateRow(index, { ...row, [child.id]: next })}
                />
                {child.id === "abd-region" ? (
                  <AbdominalRegionSelector
                    value={row[child.id] ?? ""}
                    onChange={(next) => updateRow(index, { ...row, [child.id]: next })}
                  />
                ) : null}
                {child.anatomyDiagram ? (
                  <MedicalAnatomySelector
                    field={child}
                    value={row[child.id] ?? ""}
                    sideField={child.anatomySideFieldId
                      ? field.fields.find(({ id }) => id === child.anatomySideFieldId)
                      : undefined}
                    sideValue={row[child.anatomySideFieldId ?? ""] ?? ""}
                    onChange={(regionId, sideId) => updateRow(index, {
                      ...row,
                      [child.id]: regionId,
                      ...(child.anatomySideFieldId && sideId !== undefined
                        ? { [child.anatomySideFieldId]: sideId }
                        : {}),
                    })}
                  />
                ) : null}
              </div>
            ))}
            <button type="button" className="btn-secondary text-small" onClick={() => onChange(JSON.stringify(rows.filter((_, rowIndex) => rowIndex !== index)))}>
              Eintrag entfernen
            </button>
          </section>
        );
      })}
      <button
        type="button"
        className="btn-secondary text-small"
        disabled={rows.length >= maxEntries}
        onClick={() => onChange(JSON.stringify([...rows, {}]))}
      >
        {field.addEntryLabel ?? "Eintrag hinzufügen"}
      </button>
    </fieldset>
  );
}

export default function MedicalDocumentationAssistant({
  catalog,
  developmentPreview = false,
}: {
  catalog: MedicalCatalog;
  developmentPreview?: boolean;
}) {
  const [categoryId, setCategoryId] = useState(
    catalog.categories.find(({ parentId }) => parentId === null)?.id ?? catalog.categories[0]?.id ?? "",
  );
  const [selectedModuleIds, setSelectedModuleIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<MedicalAnswers>({});
  const [editedTextBySlot, setEditedTextBySlot] = useState<Partial<Record<MedicalOutputSlot, string>>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFindingNotices, setQuickFindingNotices] = useState<Record<string, string>>({});

  const categoriesById = useMemo(
    () => new Map(catalog.categories.map((category) => [category.id, category])),
    [catalog.categories],
  );
  const currentCategory = categoriesById.get(categoryId);
  const ancestors = categoryAncestors(currentCategory, categoriesById);
  const activeRootCategoryId = ancestors[0]?.id;
  const childCategories = catalog.categories.filter(({ parentId }) => parentId === categoryId);
  const categoryModules = catalog.modules.filter(({ categoryId: moduleCategoryId }) => moduleCategoryId === categoryId);
  const rootCategories = catalog.categories.filter(({ parentId }) => parentId === null);
  const selectedModules = catalog.modules.filter(({ id }) => selectedModuleIds.includes(id));
  const allSelectedFields = selectedModules.flatMap(({ fields }) => fields);
  const allVisibleFieldIds = computeVisibleMedicalFieldIds(allSelectedFields, answers);
  const validationIssues = validateMedicalAnswers(selectedModules, answers);
  const projection = useMemo(
    () => generateMedicalDocumentation(catalog, selectedModuleIds, answers),
    [catalog, selectedModuleIds, answers],
  );
  const displayedTextBySlot = {
    1: editedTextBySlot[1] ?? projection.textBySlot[1],
    2: editedTextBySlot[2] ?? projection.textBySlot[2],
    3: editedTextBySlot[3] ?? projection.textBySlot[3],
  };
  const copyText = combineMedicalOutputSlots(displayedTextBySlot);
  const hasManualEdits = Object.keys(editedTextBySlot).length > 0;
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase("de-DE");
  const modulesToShow = normalizedSearch
    ? catalog.modules.filter((module) => {
        const categoryPath = categoryAncestors(categoriesById.get(module.categoryId), categoriesById)
          .map(({ label }) => label)
          .join(" ");
        return `${module.label} ${module.description ?? ""} ${categoryPath}`
          .toLocaleLowerCase("de-DE")
          .includes(normalizedSearch);
      })
    : categoryModules;

  function changeAnswer(fieldId: string, value: string) {
    setAnswers((current) => ({ ...current, [fieldId]: value }));
  }

  function toggleModule(module: MedicalModule) {
    if (selectedModuleIds.includes(module.id)) {
      setSelectedModuleIds((current) => current.filter((id) => id !== module.id));
      return;
    }
    setSelectedModuleIds((current) => [...current, module.id]);
  }

  function hasQuickFindingValue(fieldId: string, value: string | undefined) {
    if (!value?.trim()) return false;
    const field = selectedModules.flatMap(({ fields }) => fields).find(({ id }) => id === fieldId);
    if (field?.type !== "repeatable_group") return true;
    try {
      const rows: unknown = JSON.parse(value);
      if (!Array.isArray(rows)) return true;
      return rows.some((row) =>
        row !== null &&
        typeof row === "object" &&
        !Array.isArray(row) &&
        Object.values(row).some((entry) => typeof entry === "string" && entry.trim() !== ""),
      );
    } catch {
      return true;
    }
  }

  function applyQuickFinding(profileId: string) {
    const profile = MEDICAL_QUICK_FINDING_PROFILES.find(({ id }) => id === profileId);
    if (!profile) return;
    const entriesToApply = profile.entries.filter(({ fieldId }) =>
      !hasQuickFindingValue(fieldId, answers[fieldId]),
    );
    const existingCount = profile.entries.length - entriesToApply.length;
    setAnswers((current) => {
      const next = { ...current };
      for (const entry of entriesToApply) {
        if (!hasQuickFindingValue(entry.fieldId, current[entry.fieldId])) {
          next[entry.fieldId] = entry.value;
        }
      }
      return next;
    });
    setQuickFindingNotices((current) => ({
      ...current,
      [profileId]: `${entriesToApply.length} Befunde gesetzt; ${existingCount} bereits ausgefüllte Eingaben unverändert gelassen.`,
    }));
  }

  return (
    <main style={{ display: "grid", gap: "1.25rem" }}>
      <header>
        <p className="text-small" style={{ fontWeight: 700, color: "var(--destructive)" }}>
          {catalog.isSynthetic
            ? "TECHNISCHER PILOT – NUR SYNTHETISCHE TESTDATEN"
            : developmentPreview
              ? "ENTWICKLUNGSVORSCHAU – NICHT FACHLICH GEPRÜFT"
              : "Medizinische Dokumentationsassistenz"}
        </p>
        <h1>Medizinische Dokumentationsassistenz</h1>
        <p className="text-muted">{catalog.description}</p>
        <p className="text-muted text-small">
          Es werden keine Eingaben gespeichert oder automatisch übermittelt. Verwenden Sie hier keine echten Patientendaten.
        </p>
      </header>

      <section
        aria-label="Permanente Krankenblatttext-Vorschau"
        style={{
          position: "sticky",
          top: "0.25rem",
          zIndex: 5,
          display: "grid",
          gap: "0.35rem",
          padding: "0.6rem",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          background: "var(--background)",
        }}
      >
        <label htmlFor="medical-documentation-live-preview" className="text-small" style={{ fontWeight: 700 }}>
          Live-Vorschau · {selectedModules.length} Module ausgewählt
        </label>
        <textarea
          id="medical-documentation-live-preview"
          aria-label="Permanente Krankenblatttext-Vorschau"
          readOnly
          value={copyText}
          rows={3}
          style={{ ...fieldStyle, resize: "vertical", maxHeight: "8rem" }}
        />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
          <button
            type="button"
            className="btn-secondary text-small"
            onClick={() => document.getElementById("medical-record-preview")?.scrollIntoView({ behavior: "smooth" })}
          >
            Text bearbeiten
          </button>
          <MedicalRecordNoteCopyButton
            noteText={copyText}
            sessionId="medical-documentation-synthetic-pilot"
            label="Text kopieren"
          />
        </div>
      </section>

      <section aria-labelledby="medical-catalog-navigation">
        <h2 id="medical-catalog-navigation">Kategorien und Module</h2>
        <label htmlFor="medical-module-search" style={{ display: "grid", gap: "0.3rem", maxWidth: "38rem" }}>
          <span>Medizinische Module durchsuchen</span>
          <input
            id="medical-module-search"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Zum Beispiel Abdomen, Schwindel oder Herz"
            style={fieldStyle}
          />
        </label>
        <nav aria-label="Hauptbereiche" style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", margin: "0.6rem 0" }}>
          {rootCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              className="btn-secondary"
              aria-current={category.id === activeRootCategoryId ? "page" : undefined}
              onClick={() => setCategoryId(category.id)}
            >
              {category.label}
            </button>
          ))}
        </nav>
        <nav aria-label="Kategorien" style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
          {ancestors.map((category, index) => (
            <span key={category.id} style={{ display: "inline-flex", gap: "0.4rem", alignItems: "center" }}>
              {index > 0 ? <span aria-hidden="true">/</span> : null}
              <button type="button" className="btn-secondary text-small" aria-current={category.id === categoryId ? "page" : undefined} onClick={() => setCategoryId(category.id)}>
                {category.label}
              </button>
            </span>
          ))}
        </nav>
        {childCategories.length > 0 ? (
          <ul style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", padding: 0, listStyle: "none" }}>
            {childCategories.map((category) => (
              <li key={category.id}>
                <button type="button" className="btn-secondary" onClick={() => setCategoryId(category.id)}>
                  {category.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {modulesToShow.length > 0 ? (
          <fieldset style={{ display: "grid", gap: "0.5rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.75rem" }}>
            <legend>{normalizedSearch ? `Suchergebnisse (${modulesToShow.length})` : "Module auswählen"}</legend>
            {modulesToShow.map((module) => (
              <label key={module.id} style={{ display: "grid", gap: "0.2rem" }}>
                <span>
                  <input
                    type="checkbox"
                    checked={selectedModuleIds.includes(module.id)}
                    onChange={() => toggleModule(module)}
                  />{" "}
                  {module.label}
                </span>
                {normalizedSearch ? (
                  <span className="text-muted text-small">
                    {categoryAncestors(categoriesById.get(module.categoryId), categoriesById).map(({ label }) => label).join(" / ")}
                  </span>
                ) : null}
                {module.description ? <span className="text-muted text-small">{module.description}</span> : null}
              </label>
            ))}
          </fieldset>
        ) : <p className="text-muted text-small" role="status">{normalizedSearch ? "Keine passenden Module gefunden." : "In dieser Kategorie sind keine Module enthalten."}</p>}
        {selectedModules.length > 0 ? (
          <section aria-label="Ausgewählte Module" style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center", marginTop: "0.6rem" }}>
            <strong className="text-small">Ausgewählt:</strong>
            {selectedModules.map((module) => (
              <button
                key={module.id}
                type="button"
                className="btn-secondary text-small"
                aria-label={`${module.label} abwählen`}
                onClick={() => toggleModule(module)}
              >
                {module.label} ×
              </button>
            ))}
          </section>
        ) : null}
      </section>

      {selectedModules.length > 0 ? (
        <section aria-labelledby="medical-data-entry">
          <h2 id="medical-data-entry">Angaben</h2>
          <div style={{ display: "grid", gap: "1rem" }}>
            {selectedModules.map((module) => {
              const quickProfiles = developmentPreview
                ? MEDICAL_QUICK_FINDING_PROFILES.filter((profile) =>
                    profile.requiredModuleIds[0] === module.id &&
                    profile.requiredModuleIds.includes(module.id) &&
                    profile.requiredModuleIds.every((requiredId) => selectedModuleIds.includes(requiredId)),
                  )
                : [];
              const isExamination = categoryAncestors(
                categoriesById.get(module.categoryId),
                categoriesById,
              ).some(({ id }) => id === "examination");
              const content = (
                <fieldset style={{ display: "grid", gap: "1rem", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "1rem" }}>
                  {!isExamination ? <legend>{module.label}</legend> : null}
                  {quickProfiles.map((profile) => {
                    const fieldsToApply = profile.entries.filter(({ fieldId }) =>
                      !hasQuickFindingValue(fieldId, answers[fieldId]),
                    );
                    return (
                      <details
                        key={profile.id}
                        style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.65rem" }}
                      >
                        <summary style={{ cursor: "pointer", fontWeight: 700 }}>
                          Schnellbefund ansehen: {profile.title}
                        </summary>
                        <p className="text-muted text-small">{profile.description} Bereits erfasste Werte werden nicht überschrieben.</p>
                        <ul>
                          {profile.entries.map((entry) => (
                            <li key={entry.fieldId}>
                              <strong>{entry.label}:</strong> {entry.selectedText}
                              {answers[entry.fieldId]?.trim() ? " (bereits ausgefüllt; bleibt unverändert)" : " (wird nur durch bewusste Auswahl gesetzt)"}
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          className="btn-secondary text-small"
                          disabled={fieldsToApply.length === 0}
                          onClick={() => applyQuickFinding(profile.id)}
                        >
                          {fieldsToApply.length > 0
                            ? `${fieldsToApply.length} leere Felder mit diesen Befunden ergänzen`
                            : "Alle Befunde bereits ausgefüllt"}
                        </button>
                        {quickFindingNotices[profile.id] ? (
                          <p role="status" className="text-small">{quickFindingNotices[profile.id]}</p>
                        ) : null}
                      </details>
                    );
                  })}
                  {module.fields.filter((field) => allVisibleFieldIds.has(field.id)).map((field) => (
                    <div key={field.id} style={{ display: "grid", gap: "0.25rem" }}>
                      {field.type === "repeatable_group" ? (
                        <RepeatableFieldEditor
                          field={field}
                          value={answers[field.id] ?? ""}
                          onChange={(next) => changeAnswer(field.id, next)}
                        />
                      ) : (
                        <MedicalScalarInput
                          field={field}
                          value={answers[field.id] ?? ""}
                          required={isMedicalFieldRequired(field, answers, allVisibleFieldIds, allSelectedFields)}
                          onChange={(next) => changeAnswer(field.id, next)}
                        />
                      )}
                      <button
                        type="button"
                        className="btn-secondary text-small"
                        style={{ width: "fit-content" }}
                        disabled={!answers[field.id]}
                        onClick={() => changeAnswer(field.id, "")}
                      >
                        Eingabe zurücksetzen
                      </button>
                    </div>
                  ))}
                </fieldset>
              );
              return isExamination ? (
                <details key={module.id} style={{ display: "grid", gap: "0.5rem" }}>
                  <summary style={{ cursor: "pointer", fontWeight: 700, padding: "0.4rem" }}>{module.label}</summary>
                  {content}
                </details>
              ) : (
                <div key={module.id}>{content}</div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="medical-record-preview" style={{ display: "grid", gap: "0.6rem" }}>
        <h2 id="medical-record-preview">Krankenblatttext – bearbeiten</h2>
        {validationIssues.length > 0 ? (
          <div className="text-muted text-small" role="status">
            <p>
              {validationIssues.length} Eingabe{validationIssues.length === 1 ? "" : "n"} noch unvollständig, ungültig oder zu prüfen. Die Vorschau enthält nur ausgewählte, sichtbare Angaben.
            </p>
            <ul>
              {validationIssues.map((issue) => (
                <li key={`${issue.path}:${issue.message}`}>
                  {issue.severity === "warning" ? "Bitte prüfen: " : "Eingabe prüfen: "}
                  {issue.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {([1, 2, 3] as const).map((slot) => (
          <label key={slot} style={{ display: "grid", gap: "0.3rem" }}>
            <span>Ausgabebereich {slot} – APP_TEXT_{slot}</span>
            <textarea
              value={displayedTextBySlot[slot]}
              onChange={(event) => setEditedTextBySlot((current) => ({ ...current, [slot]: event.target.value }))}
              rows={Math.max(3, displayedTextBySlot[slot].split("\n").length + 1)}
              style={{ ...fieldStyle, resize: "vertical" }}
              aria-label={`Bearbeitbarer Krankenblatttext, Ausgabebereich ${slot}`}
            />
          </label>
        ))}
        {hasManualEdits ? (
          <button type="button" className="btn-secondary text-small" style={{ width: "fit-content" }} onClick={() => setEditedTextBySlot({})}>
            Text aus den Angaben neu erzeugen
          </button>
        ) : null}
      </section>
    </main>
  );
}
