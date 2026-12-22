"use client";

import { useState } from "react";
import InternalDocumentationBlockOrganizer from "@/components/InternalDocumentationBlockOrganizer";
import type { InternalBlockPlacement } from "@/lib/questionnaire/internalBlockLayout";
import type { PracticeDocumentationBlockSummary } from "@/lib/practice/documentationBlocks";
import type { PracticeDocumentationTemplate } from "@/lib/practice/documentationTemplates";

export default function InternalDocumentationLauncherBlocks({
  availableBlocks,
  practiceTemplates,
  primaryTemplateId,
  blockLayout,
  onToggleBlock,
  onAddBlock,
  onBlockLayoutChange,
  disabled = false,
}: {
  availableBlocks: PracticeDocumentationBlockSummary[];
  practiceTemplates: PracticeDocumentationTemplate[];
  primaryTemplateId: string;
  blockLayout: InternalBlockPlacement[];
  onToggleBlock: (blockId: string, placement?: InternalBlockPlacement) => void;
  onAddBlock: (blockId: string, placement?: InternalBlockPlacement) => void;
  onBlockLayoutChange: (layout: InternalBlockPlacement[]) => void;
  disabled?: boolean;
}) {
  const [addingBlocks, setAddingBlocks] = useState(false);
  const [search, setSearch] = useState("");
  const [sourceTemplateId, setSourceTemplateId] = useState("");
  const selectedIds = new Set(blockLayout.map(({ blockId }) => blockId));
  const sortedTemplates = [...practiceTemplates].sort((left, right) =>
    left.name.localeCompare(right.name, "de", { sensitivity: "base" }) || left.id.localeCompare(right.id),
  );
  const templatePlacements = new Map(sortedTemplates.map((template) => [
    template.id,
    new Map(template.blockLayout.map((placement) => [placement.blockId, placement])),
  ]));
  const templateNamesByBlock = new Map<string, string[]>();
  for (const template of sortedTemplates) {
    for (const { blockId } of template.blockLayout) {
      const names = templateNamesByBlock.get(blockId) ?? [];
      names.push(template.name);
      templateNamesByBlock.set(blockId, names);
    }
  }
  function provenance(blockId: string) {
    const names = templateNamesByBlock.get(blockId) ?? [];
    return names.length > 0 ? `Vorlagen: ${names.join(", ")}` : "In keiner aktiven Vorlage";
  }
  function sourcePlacement(blockId: string) {
    const sourceTemplate = sourceTemplateId
      ? sortedTemplates.find((template) => template.id === sourceTemplateId)
      : sortedTemplates.find((template) => template.id === primaryTemplateId && templatePlacements.get(template.id)?.has(blockId))
        ?? sortedTemplates.find((template) => templatePlacements.get(template.id)?.has(blockId));
    const placement = sourceTemplate ? templatePlacements.get(sourceTemplate.id)?.get(blockId) : undefined;
    return placement && sourceTemplate
      ? { placement, label: `Abschnitt ${placement.section} aus „${sourceTemplate.name}“` }
      : null;
  }
  const matchingBlocks = availableBlocks
    .filter((block) => !selectedIds.has(block.id))
    .filter((block) => !sourceTemplateId || templatePlacements.get(sourceTemplateId)?.has(block.id))
    .filter((block) => `${block.title} ${provenance(block.id)}`.toLocaleLowerCase("de")
      .includes(search.trim().toLocaleLowerCase("de")))
    .sort((left, right) => left.title.localeCompare(right.title, "de", { sensitivity: "base" }) || left.id.localeCompare(right.id));
  const labels = Object.fromEntries(availableBlocks.map((block) => [block.id, `${block.title} · ${provenance(block.id)}`]));
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "0.65rem" }}>
      <legend style={{ fontWeight: 600, marginBottom: "0.25rem" }}>Bausteine</legend>
      {blockLayout.length === 0 ? <p className="text-muted text-small" style={{ margin: 0 }}>Noch keine Bausteine ausgewählt.</p> : (
        <div style={{ display: "grid", gap: "0.4rem" }}>
          {blockLayout.map(({ blockId }) => <label key={blockId} style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
            <input type="checkbox" checked onChange={() => onToggleBlock(blockId)} disabled={disabled} data-selected-internal-block={blockId} />
            <span>{availableBlocks.find((block) => block.id === blockId)?.title ?? blockId}
              <small className="text-muted" style={{ display: "block" }}>{provenance(blockId)}</small>
            </span>
          </label>)}
        </div>
      )}
      {availableBlocks.some((block) => !selectedIds.has(block.id)) && <button type="button" disabled={disabled} aria-expanded={addingBlocks} onClick={() => setAddingBlocks((current) => !current)} style={{ justifySelf: "start" }}>
        {addingBlocks ? "Auswahl schließen" : "+ Baustein hinzufügen"}
      </button>}
      {addingBlocks && <div aria-label="Verfügbare Bausteine" style={{ display: "grid", gap: "0.5rem" }}>
        <label>
          Baustein suchen
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} disabled={disabled} autoComplete="off" style={{ display: "block", marginTop: "0.35rem", width: "100%" }} />
        </label>
        <label>
          Zugehörige Vorlage
          <select value={sourceTemplateId} onChange={(event) => setSourceTemplateId(event.target.value)} disabled={disabled} style={{ display: "block", marginTop: "0.35rem", width: "100%" }}>
            <option value="">Alle Bausteine</option>
            {sortedTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
          </select>
        </label>
        {matchingBlocks.map((block) => {
          const source = sourcePlacement(block.id);
          return <label key={block.id} style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem" }}>
            <input type="checkbox" checked={false} onChange={() => onAddBlock(block.id, source?.placement)} disabled={disabled} data-available-internal-block={block.id} />
            <span>{block.title}
              <small className="text-muted" style={{ display: "block" }}>{provenance(block.id)}{source ? ` · ${source.label}` : " · Abschnitt 1 (Standard)"}</small>
            </span>
          </label>;
        })}
        {matchingBlocks.length === 0 && <span className="text-muted text-small">Keine passenden Bausteine.</span>}
      </div>}
      {blockLayout.length > 0 && <InternalDocumentationBlockOrganizer placements={blockLayout} blockLabels={labels} onChange={onBlockLayoutChange} disabled={disabled} />}
    </fieldset>
  );
}
