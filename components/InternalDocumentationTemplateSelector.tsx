"use client";

import { useState } from "react";
import type { PracticeDocumentationTemplate } from "@/lib/practice/documentationTemplates";

export default function InternalDocumentationTemplateSelector({
  practiceTemplates,
  onSelect,
  addedTemplateIds,
  onAddTemplate,
  disabled = false,
}: {
  practiceTemplates: PracticeDocumentationTemplate[];
  onSelect: (template: PracticeDocumentationTemplate | null) => void;
  addedTemplateIds: string[];
  onAddTemplate: (template: PracticeDocumentationTemplate) => void;
  disabled?: boolean;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [primarySearch, setPrimarySearch] = useState("");
  const [additionalSearch, setAdditionalSearch] = useState("");
  const [showAdditional, setShowAdditional] = useState(false);
  const sortedTemplates = [...practiceTemplates].sort((left, right) =>
    left.name.localeCompare(right.name, "de", { sensitivity: "base" }) || left.id.localeCompare(right.id),
  );
  const primaryMatches = sortedTemplates.filter((template) =>
    template.id === selectedId || template.name.toLocaleLowerCase("de").includes(primarySearch.trim().toLocaleLowerCase("de")),
  );
  const additionalMatches = sortedTemplates.filter((template) =>
    template.id !== selectedId && !addedTemplateIds.includes(template.id) &&
    template.name.toLocaleLowerCase("de").includes(additionalSearch.trim().toLocaleLowerCase("de")),
  );

  return (
    <div style={{ display: "grid", gap: "0.5rem" }}>
      <label>
        Vorlage suchen
        <input
          type="search"
          value={primarySearch}
          onChange={(event) => setPrimarySearch(event.target.value)}
          disabled={disabled}
          autoComplete="off"
          style={{ display: "block", marginTop: "0.5rem", width: "100%" }}
        />
      </label>
      <label>
        Erste Vorlage
        <select
          value={selectedId}
          disabled={disabled}
          onChange={(event) => {
            const template = practiceTemplates.find((candidate) => candidate.id === event.target.value) ?? null;
            setSelectedId(event.target.value);
            setShowAdditional(false);
            onSelect(template);
          }}
          style={{ marginTop: "0.5rem" }}
        >
          <option value="">Keine Vorlage ausgewählt</option>
          {primaryMatches.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
        </select>
      </label>
      {selectedId ? <>
        {addedTemplateIds.length > 0 && <p className="text-muted text-small" style={{ margin: 0 }}>
          Ergänzt: {addedTemplateIds.map((id) => practiceTemplates.find((template) => template.id === id)?.name ?? id).join(", ")}
        </p>}
        <button type="button" disabled={disabled} aria-expanded={showAdditional} onClick={() => setShowAdditional((current) => !current)} style={{ justifySelf: "start" }}>
          {showAdditional ? "Vorlagenauswahl schließen" : "Vorlage hinzufügen"}
        </button>
        {showAdditional && <div style={{ display: "grid", gap: "0.5rem" }}>
          <label>
            Weitere Vorlage suchen
            <input
              type="search"
              value={additionalSearch}
              onChange={(event) => setAdditionalSearch(event.target.value)}
              disabled={disabled}
              autoComplete="off"
              style={{ display: "block", marginTop: "0.5rem", width: "100%" }}
            />
          </label>
          <div aria-label="Weitere Vorlagen" style={{ display: "grid", gap: "0.35rem" }}>
            {additionalMatches.map((template) => <button
              key={template.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                onAddTemplate(template);
                setAdditionalSearch("");
                setShowAdditional(false);
              }}
              style={{ justifySelf: "start" }}
            >
              + {template.name}
            </button>)}
            {additionalMatches.length === 0 && <span className="text-muted text-small">Keine passende Vorlage.</span>}
          </div>
        </div>}
      </> : null}
    </div>
  );
}
