"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import InternalDocumentationLauncherBlocks from "@/components/InternalDocumentationLauncherBlocks";
import InternalDocumentationTemplateSelector from "@/components/InternalDocumentationTemplateSelector";
import InternalDocumentTitleField from "@/components/InternalDocumentTitleField";
import {
  appendInternalBlockPlacements,
  compactInternalBlockPlacements,
  mergeInternalBlockPlacements,
  normalizeInternalBlockPlacements,
  type InternalBlockPlacement,
} from "@/lib/questionnaire/internalBlockLayout";
import { resolveInternalDocumentTitle, type InternalDocumentTitleOption } from "@/lib/questionnaire/internalDocumentTitle";
import { PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS, type PracticeDocumentationBlockSummary } from "@/lib/practice/documentationBlocks";
import type { PracticeDocumentationTemplate } from "@/lib/practice/documentationTemplates";

export default function InternalDocumentationLauncherForm({
  availableBlocks = [],
  practiceTemplates = [],
  endpoint,
  patientReferenceHint,
  submitLabel = "Dokumentation starten",
}: {
  availableBlocks?: PracticeDocumentationBlockSummary[];
  practiceTemplates?: PracticeDocumentationTemplate[];
  endpoint: string;
  patientReferenceHint?: string;
  submitLabel?: string;
}) {
  const router = useRouter();
  const [patientReference, setPatientReference] = useState("");
  const [documentKind, setDocumentKind] = useState<"documentation" | "profile">("documentation");
  const [outputFormat, setOutputFormat] = useState<"informell" | "formell">("informell");
  const [documentTitleOption, setDocumentTitleOption] = useState<InternalDocumentTitleOption | "">("");
  const [customDocumentTitle, setCustomDocumentTitle] = useState("");
  const [blockLayout, setBlockLayout] = useState<InternalBlockPlacement[]>([]);
  const [primaryTemplateId, setPrimaryTemplateId] = useState("");
  const [addedTemplateIds, setAddedTemplateIds] = useState<string[]>([]);
  const [needsSectionReview, setNeedsSectionReview] = useState(false);
  const [outputVariantIds, setOutputVariantIds] = useState<string[]>([]);
  const [patientSignatureRequired, setPatientSignatureRequired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyTemplate(template: PracticeDocumentationTemplate | null) {
    setPrimaryTemplateId(template?.id ?? "");
    setAddedTemplateIds([]);
    setNeedsSectionReview(false);
    if (!template) {
      setBlockLayout([]);
      setOutputVariantIds([]);
      setPatientSignatureRequired(false);
      return;
    }
    setBlockLayout(template.blockLayout.map((placement) => ({ ...placement })));
    setOutputVariantIds(template.outputVariantIds ?? []);
    setOutputFormat(template.outputFormat);
    setDocumentTitleOption(template.documentTitleOption as InternalDocumentTitleOption);
    setCustomDocumentTitle("");
    setPatientSignatureRequired(template.patientSignatureRequired === true);
  }

  function addTemplate(template: PracticeDocumentationTemplate) {
    if (template.id === primaryTemplateId || addedTemplateIds.includes(template.id)) return;
    setBlockLayout((current) => mergeInternalBlockPlacements(current, template.blockLayout));
    setAddedTemplateIds((current) => current.includes(template.id) ? current : [...current, template.id]);
    setNeedsSectionReview(true);
  }

  function changeDocumentKind(nextKind: "documentation" | "profile") {
    setDocumentKind(nextKind);
    setPatientReference("");
    setBlockLayout([]);
    setPrimaryTemplateId("");
    setAddedTemplateIds([]);
    setNeedsSectionReview(false);
    setOutputVariantIds([]);
    setPatientSignatureRequired(false);
    setDocumentTitleOption(nextKind === "profile" ? "steckbrief" : "");
    setCustomDocumentTitle("");
    setError(null);
  }

  function toggleBlock(blockId: string) {
    if (blockLayout.some((placement) => placement.blockId === blockId)) {
      setBlockLayout(compactInternalBlockPlacements(blockLayout.filter((placement) => placement.blockId !== blockId)));
    } else {
      setBlockLayout(appendInternalBlockPlacements(blockLayout, [blockId]));
    }
  }

  function addBlock(blockId: string, placement?: InternalBlockPlacement) {
    setBlockLayout((current) => placement
      ? mergeInternalBlockPlacements(current, [{ ...placement }])
      : appendInternalBlockPlacements(current, [blockId]));
  }

  async function start(event: React.FormEvent) {
    event.preventDefault();
    if (documentKind === "documentation" && !patientReference.trim()) {
      setError("Bitte Patientenreferenz angeben.");
      return;
    }
    if (!documentTitleOption) {
      setError("Bitte Dokumenttitel angeben.");
      return;
    }
    try {
      resolveInternalDocumentTitle(documentTitleOption, customDocumentTitle);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Bitte Dokumenttitel angeben.");
      return;
    }
    if (blockLayout.length === 0) {
      setError("Bitte mindestens einen Dokumentationsbaustein auswählen.");
      return;
    }
    let normalizedLayout: InternalBlockPlacement[];
    try {
      normalizedLayout = normalizeInternalBlockPlacements(blockLayout.map(({ blockId }) => blockId), blockLayout);
    } catch {
      setError("Dokumentationsbausteine konnten nicht verarbeitet werden.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedBlockIds: normalizedLayout.map(({ blockId }) => blockId),
          blockLayout: normalizedLayout,
          patientReference: patientReference.trim(),
          documentKind,
          outputFormat,
          outputVariantIds,
          documentTitleOption,
          ...(patientSignatureRequired ? { patientSignatureRequired: true } : {}),
          ...(documentTitleOption === "andere" ? { customDocumentTitle } : {}),
        }),
      });
      const data = await response.json() as { link?: string; error?: string };
      if (!response.ok || !data.link) {
        setError(data.error ?? "Dokumentation konnte nicht gestartet werden.");
        return;
      }
      router.push(new URL(data.link).pathname);
    } catch {
      setError("Netzwerkfehler");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={start} style={{ display: "grid", gap: "0.75rem", maxWidth: "32rem", width: "100%" }}>
      <div role="group" aria-label="Dokumentationsbereich" style={{ display: "flex", gap: "0.5rem" }}>
        <button type="button" aria-pressed={documentKind === "documentation"} onClick={() => changeDocumentKind("documentation")} disabled={saving}>Dokumentationen</button>
        <button type="button" aria-pressed={documentKind === "profile"} onClick={() => changeDocumentKind("profile")} disabled={saving}>Steckbriefe</button>
      </div>
      {documentKind === "documentation" ? <>
        <label>Patientenreferenz<input autoFocus required autoComplete="off" value={patientReference} onChange={(event) => setPatientReference(event.target.value)} disabled={saving} style={{ marginTop: "0.5rem" }} /></label>
        {patientReferenceHint ? <p className="text-muted text-small" style={{ margin: 0 }}>{patientReferenceHint}</p> : null}
      </> : null}
      <label>Ausgabeform<select value={outputFormat} onChange={(event) => setOutputFormat(event.target.value as "informell" | "formell")} disabled={saving}>
        <option value="informell">Informell</option><option value="formell">Formell</option>
      </select></label>
      <InternalDocumentTitleField option={documentTitleOption} customTitle={customDocumentTitle} onOptionChange={setDocumentTitleOption} onCustomTitleChange={setCustomDocumentTitle} includeProfileTitle={documentKind === "profile"} disabled={saving} />
      <InternalDocumentationTemplateSelector
        key={documentKind}
        practiceTemplates={practiceTemplates.filter((template) => template.category === documentKind)}
        onSelect={applyTemplate}
        addedTemplateIds={addedTemplateIds}
        onAddTemplate={addTemplate}
        disabled={saving}
      />
      {needsSectionReview && <p className="text-muted text-small" role="status" style={{ margin: 0 }}>
        Bitte prüfen Sie die Abschnittszuordnung der ergänzten Bausteine.
      </p>}
      <InternalDocumentationLauncherBlocks
        availableBlocks={availableBlocks.filter((block) =>
          (block.allowedTemplateCategories ?? ["documentation"]).includes(documentKind),
        )}
        practiceTemplates={practiceTemplates.filter((template) => template.category === documentKind)}
        primaryTemplateId={primaryTemplateId}
        blockLayout={blockLayout}
        onToggleBlock={toggleBlock}
        onAddBlock={addBlock}
        onBlockLayoutChange={setBlockLayout}
        disabled={saving}
      />
      {(() => {
        const selectedBlocks = blockLayout.flatMap(({ blockId }) => {
          const block = availableBlocks.find((candidate) => candidate.id === blockId);
          return block ? [block] : [];
        });
        const findings = outputVariantIds.flatMap((variantId) => {
          const variant = PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS.find(({ id }) => id === variantId);
          if (!variant) return [];
          const missing = selectedBlocks.filter((block) => block.outputVariantStatuses?.[variantId] === "missing");
          const disabledOutput = selectedBlocks.filter((block) => block.outputVariantStatuses?.[variantId] === "disabled");
          return [
            ...(missing.length > 0 ? [{ label: `${variant.label}: Ausgabekonfiguration fehlt für ${missing.map((block) => block.title).join(", ")}.` }] : []),
            ...(disabledOutput.length > 0 ? [{ label: `${variant.label}: Ausgabe bewusst deaktiviert für ${disabledOutput.map((block) => block.title).join(", ")}.` }] : []),
          ];
        });
        return findings.length > 0 ? <div role="status" aria-label="Ausgabekonfiguration" className="text-muted text-small">
          {findings.map(({ label }) => <p key={label} style={{ margin: 0 }}>{label}</p>)}
        </div> : null;
      })()}
      {documentKind === "profile" && practiceTemplates.every((template) => template.category !== "profile") ? <p className="text-muted text-small">Noch keine Steckbriefvorlage angelegt.</p> : null}
      {error && <p className="text-error" role="alert">{error}</p>}
      <button type="submit" disabled={saving}>{saving ? "Wird gestartet…" : submitLabel}</button>
    </form>
  );
}
