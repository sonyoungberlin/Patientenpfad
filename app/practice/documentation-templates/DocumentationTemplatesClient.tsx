"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import InternalDocumentationBlockOrganizer from "@/components/InternalDocumentationBlockOrganizer";
import {
  appendInternalBlockPlacements,
  compactInternalBlockPlacements,
  type InternalBlockPlacement,
} from "@/lib/questionnaire/internalBlockLayout";
import { INTERNAL_DOCUMENT_TITLE_OPTIONS } from "@/lib/questionnaire/internalDocumentTitle";
import { PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS } from "@/lib/practice/documentationBlocks";

type PracticeTemplateRow = {
  id: string;
  name: string;
  category?: string | null;
  isActive: boolean;
  blockLayout: unknown;
  outputFormat?: string | null;
  outputVariantIds?: string[];
  documentTitleOption?: string | null;
  patientSignatureRequired?: boolean;
};

type AvailableBlock = {
  id: string;
  title: string;
  allowedTemplateCategories?: Array<"documentation" | "profile">;
  outputVariantIds?: string[];
  outputTextVariantIds?: string[];
};

export default function DocumentationTemplatesClient({
  initialTemplates,
  availableBlocks,
}: {
  initialTemplates: PracticeTemplateRow[];
  availableBlocks: AvailableBlock[];
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<"documentation" | "profile">("documentation");
  const [outputFormat, setOutputFormat] = useState<"informell" | "formell">("informell");
  const [outputVariantIds, setOutputVariantIds] = useState<string[]>([]);
  const [documentTitleOption, setDocumentTitleOption] = useState("bericht");
  const [blockLayout, setBlockLayout] = useState<InternalBlockPlacement[]>([]);
  const [patientSignatureRequired, setPatientSignatureRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const editorFormRef = useRef<HTMLFormElement>(null);
  const blockLabels = Object.fromEntries(availableBlocks.map((block) => [block.id, block.title]));
  const categoryBlocks = availableBlocks.filter((block) =>
    (block.allowedTemplateCategories ?? ["documentation"]).includes(category),
  );
  const outputWarnings = PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS
    .filter(({ id }) => outputVariantIds.includes(id))
    .map(({ id, label }) => ({
      label,
      blocks: blockLayout.flatMap(({ blockId }) => {
        const block = availableBlocks.find((candidate) => candidate.id === blockId);
        return block && !block.outputVariantIds?.includes(id) ? [block.title] : [];
      }),
    }))
    .filter(({ blocks }) => blocks.length > 0);
  const emptyOutputWarnings = PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS
    .filter(({ id }) => outputVariantIds.includes(id) && blockLayout.length > 0)
    .filter(({ label }) => !outputWarnings.some((warning) => warning.label === label))
    .filter(({ id }) => !blockLayout.some(({ blockId }) => (
      availableBlocks.find((block) => block.id === blockId)?.outputTextVariantIds?.includes(id)
    )));

  useEffect(() => {
    if (!editingId || !editorFormRef.current) return;
    editorFormRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    const firstInput = editorFormRef.current.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'input:not([type="checkbox"]), textarea',
    );
    firstInput?.focus({ preventScroll: true });
  }, [editingId]);

  function reset() {
    setEditingId(null);
    setName("");
    setCategory("documentation");
    setOutputFormat("informell");
    setOutputVariantIds([]);
    setDocumentTitleOption("bericht");
    setBlockLayout([]);
    setPatientSignatureRequired(false);
    setError(null);
  }

  function startEdit(template: PracticeTemplateRow) {
    setEditingId(template.id);
    setName(template.name);
    setCategory(template.category === "profile" ? "profile" : "documentation");
    setOutputFormat(template.outputFormat === "formell" ? "formell" : "informell");
    setOutputVariantIds(template.outputVariantIds ?? []);
    setDocumentTitleOption(template.documentTitleOption ?? "bericht");
    setBlockLayout(Array.isArray(template.blockLayout)
      ? structuredClone(template.blockLayout) as InternalBlockPlacement[] : []);
    setPatientSignatureRequired(template.patientSignatureRequired === true);
    setError(null);
  }

  function toggleBlock(blockId: string) {
    if (blockLayout.some((item) => item.blockId === blockId)) {
      setBlockLayout(compactInternalBlockPlacements(blockLayout.filter((item) => item.blockId !== blockId)));
    } else {
      setBlockLayout(appendInternalBlockPlacements(blockLayout, [blockId]));
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch(
      editingId ? `/api/practice/documentation-templates/${editingId}` : "/api/practice/documentation-templates",
      {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, category, outputFormat, outputVariantIds, documentTitleOption, blockLayout, patientSignatureRequired }),
      },
    );
    const result = await response.json() as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !result.ok) {
      setError(result.error ?? "Dokumentationsvorlage konnte nicht gespeichert werden.");
      return;
    }
    reset();
    router.refresh();
  }

  async function deactivate(id: string) {
    setBusy(true);
    const response = await fetch(`/api/practice/documentation-templates/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    const result = await response.json() as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !result.ok) {
      setError(result.error ?? "Dokumentationsvorlage konnte nicht deaktiviert werden.");
      return;
    }
    if (editingId === id) reset();
    router.refresh();
  }

  async function duplicate(id: string) {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/practice/documentation-templates/${id}`, { method: "POST" });
    const result = await response.json() as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !result.ok) {
      setError(result.error ?? "Dokumentationsvorlage konnte nicht dupliziert werden.");
      return;
    }
    router.refresh();
  }

  async function detachSharedBlocks(template: PracticeTemplateRow) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const url = `/api/practice/documentation-templates/${template.id}/detach-shared-blocks`;
    try {
      const previewResponse = await fetch(url);
      const preview = await previewResponse.json() as {
        ok?: boolean;
        error?: string;
        templateName?: string;
        blocks?: Array<{ id: string; title: string }>;
      };
      if (!previewResponse.ok || !preview.ok || !preview.blocks) {
        setError(preview.error ?? "Gemeinsam verwendete Bausteine konnten nicht ermittelt werden.");
        return;
      }
      if (preview.blocks.length === 0) {
        setNotice(`In „${preview.templateName ?? template.name}“ gibt es derzeit keine gemeinsam verwendeten Bausteine.`);
        return;
      }
      const blockNames = preview.blocks.map(({ title }) => `- ${title}`).join("\n");
      const confirmed = window.confirm(
        `In der Vorlage „${preview.templateName ?? template.name}“ werden folgende gemeinsam verwendete Bausteine kopiert und nur dort ersetzt:\n\n${blockNames}\n\n` +
        "Originalbausteine und andere Vorlagen bleiben unverändert. Bereits gestartete Sitzungen bleiben unverändert. Möchten Sie fortfahren?",
      );
      if (!confirmed) return;

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedBlockIds: preview.blocks.map(({ id }) => id) }),
      });
      const result = await response.json() as { ok?: boolean; status?: string; blocks?: unknown[]; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Gemeinsam verwendete Bausteine konnten nicht entkoppelt werden.");
        return;
      }
      const count = result.blocks?.length ?? preview.blocks.length;
      setNotice(`${count} Baustein${count === 1 ? " wurde" : "e wurden"} in „${preview.templateName ?? template.name}“ durch eigenständige Kopien ersetzt. Bereits gestartete Sitzungen bleiben unverändert.`);
      router.refresh();
    } catch {
      setError("Gemeinsam verwendete Bausteine konnten nicht entkoppelt werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteTemplate(template: PracticeTemplateRow) {
    if (!window.confirm(`Vorlage „${template.name}“ wirklich dauerhaft löschen?`)) return;
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/practice/documentation-templates/${template.id}`, { method: "DELETE" });
    const result = await response.json() as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !result.ok) {
      setError(result.error ?? "Dokumentationsvorlage konnte nicht gelöscht werden.");
      return;
    }
    if (editingId === template.id) reset();
    router.refresh();
  }

  return (
    <>
      <section>
        <h2>Eigene Vorlagen</h2>
        {notice && <p role="status" className="text-muted">{notice}</p>}
        {error && <p role="alert" className="text-error">{error}</p>}
        {initialTemplates.length === 0 ? <p className="text-muted">Noch keine Vorlagen angelegt.</p> : (
          <table><thead><tr><th>Name</th><th>Bereich</th><th>Status</th><th>Aktionen</th></tr></thead><tbody>
            {initialTemplates.map((template) => <tr key={template.id}>
              <td>{template.name}</td><td>{template.category === "profile" ? "Steckbrief" : "Dokumentation"}</td><td>{template.isActive ? "Aktiv" : "Inaktiv"}</td>
              <td><div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="button" onClick={() => startEdit(template)} disabled={busy}>Bearbeiten</button>
                <button type="button" onClick={() => void duplicate(template.id)} disabled={busy}>Duplizieren</button>
                <button type="button" onClick={() => void detachSharedBlocks(template)} disabled={busy}>Geteilte Bausteine entkoppeln</button>
                {template.isActive && <button type="button" onClick={() => void deactivate(template.id)} disabled={busy}>Deaktivieren</button>}
                {!template.isActive && <button type="button" onClick={() => void deleteTemplate(template)} disabled={busy}>Löschen</button>}
              </div></td>
            </tr>)}
          </tbody></table>
        )}
      </section>
      <form ref={editorFormRef} onSubmit={(event) => void save(event)} style={{ display: "grid", gap: "1rem" }}>
        <h2>{editingId ? "Vorlage bearbeiten" : "Vorlage anlegen"}</h2>
        <label>Vorlagenname<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required disabled={busy} /></label>
        <label>Bereich<select value={category} onChange={(event) => {
          const nextCategory = event.target.value as "documentation" | "profile";
          setCategory(nextCategory);
          if (nextCategory === "profile") {
            setDocumentTitleOption("steckbrief");
            setPatientSignatureRequired(false);
          }
        }} disabled={busy}><option value="documentation">Dokumentation</option><option value="profile">Steckbrief</option></select></label>
        <label>Ausgabeform<select value={outputFormat} onChange={(event) => setOutputFormat(event.target.value as "informell" | "formell")} disabled={busy}>
          <option value="informell">Informell</option><option value="formell">Formell</option>
        </select></label>
        <fieldset style={{ display: "grid", gap: "0.5rem" }}>
          <legend>Angebotene Ausgaben</legend>
          {PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS.map(({ id, label }) => <label key={id} style={{ display: "flex", gap: "0.5rem" }}>
            <input
              type="checkbox"
              checked={outputVariantIds.includes(id)}
              onChange={(event) => setOutputVariantIds((current) => event.target.checked
                ? [...current, id]
                : current.filter((value) => value !== id))}
              disabled={busy}
            />
            {label}
          </label>)}
        </fieldset>
        {category === "documentation" ? <label style={{ display: "flex", gap: "0.5rem" }}><input type="checkbox" checked={patientSignatureRequired} onChange={(event) => setPatientSignatureRequired(event.target.checked)} disabled={busy} />Patientenunterschrift erforderlich</label> : null}
        <label>Dokumenttitel<select value={documentTitleOption} onChange={(event) => setDocumentTitleOption(event.target.value)} disabled={busy}>
          {INTERNAL_DOCUMENT_TITLE_OPTIONS.filter((option) => option.value !== "andere" && (category === "profile" || option.value !== "steckbrief")).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>
        <fieldset style={{ display: "grid", gap: "0.5rem" }}>
          <legend>Bausteine</legend>
          {categoryBlocks.length === 0 ? <p className="text-muted">Bitte zuerst passende Bausteine in der Dokumentationsbibliothek anlegen.</p> : categoryBlocks.map((block) => (
            <label key={block.id} style={{ display: "flex", gap: "0.5rem" }}>
              <input type="checkbox" checked={blockLayout.some((item) => item.blockId === block.id)} onChange={() => toggleBlock(block.id)} disabled={busy} />
              {block.title}
            </label>
          ))}
        </fieldset>
        {blockLayout.length > 0 && <InternalDocumentationBlockOrganizer placements={blockLayout} blockLabels={blockLabels} onChange={setBlockLayout} disabled={busy} />}
        {outputWarnings.length > 0 && <div role="status" className="text-muted">
          <strong>Für diese Ausgaben fehlen Festlegungen an Bausteinen:</strong>
          <ul>{outputWarnings.map(({ label, blocks }) => <li key={label}>{label}: {blocks.join(", ")}</li>)}</ul>
          <p>„Nicht relevant“ gilt als bewusste Festlegung; fehlende Konfiguration wird nicht durch Ersatztexte ergänzt.</p>
        </div>}
        {emptyOutputWarnings.length > 0 && <div role="status" className="text-muted">
          <strong>Für diese Ausgaben ist in den ausgewählten Bausteinen kein Text vorhanden:</strong>
          <ul>{emptyOutputWarnings.map(({ label }) => <li key={label}>{label}</li>)}</ul>
          <p>Prüfen Sie, ob diese Ausgabe in der Vorlage sinnvoll ist.</p>
        </div>}
        {error && <p role="alert" className="text-error">{error}</p>}
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button type="submit" disabled={busy || !name.trim() || blockLayout.length === 0}>Speichern</button>
          {editingId && <button type="button" onClick={reset} disabled={busy}>Abbrechen</button>}
        </div>
      </form>
    </>
  );
}
