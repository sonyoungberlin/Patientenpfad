"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  removePracticeDocumentationAdditionalField,
  removePracticeDocumentationOption,
  renamePracticeDocumentationAdditionalField,
} from "@/lib/practice/documentationBlocks";
import { PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS } from "@/lib/practice/documentationBlocks";
import type {
  PracticeDocumentationBlockDefinition,
  PracticeDocumentationBlockType,
  PracticeDocumentationAdditionalFieldInput,
  PracticeDocumentationFieldOptionInput,
  PracticeDocumentationOptionInput,
  PracticeDocumentationOutputVariantInput,
  PracticeDocumentationVariantOutputTextInput,
  PracticeDocumentationSegmentInput,
  PracticeDocumentationTemplateCategory,
} from "@/lib/practice/documentationBlocks";
import type { DocumentationSegment, RepeatableDocumentationSegment } from "@/lib/questionnaire/blockCatalog";
import { PRACTICE_DOCUMENTATION_PROFILE_BLOCKS } from "@/lib/practice/documentationProfileBlocks";
import { formatSelectedOptionList, mapConditionalFieldList, type ConditionalFieldList } from "@/lib/questionnaire/selectedOptionList";

type BlockRow = {
  id: string;
  title: string;
  definition: PracticeDocumentationBlockDefinition;
  isActive: boolean;
  isSystem?: boolean;
  usedInTemplates?: Array<{ id: string; name: string }>;
};

type TemplateRow = {
  id: string;
  name: string;
  placements: Array<{ blockId: string; section: 1 | 2 | 3; order: number }>;
};

type Draft = {
  title: string;
  blockType: PracticeDocumentationBlockType;
  documentationItemType: "bodyText" | "listItem";
  text: string;
  helperText: string;
  unit: string;
  required: boolean;
  sharedDocumentationText: string;
  documentationSegments: PracticeDocumentationSegmentInput[];
  options: PracticeDocumentationOptionInput[];
  additionalFields: PracticeDocumentationAdditionalFieldInput[];
  allowedTemplateCategories: PracticeDocumentationTemplateCategory[];
  outputVariants: Record<string, PracticeDocumentationOutputVariantInput>;
};

type SegmentSource = {
  id: string;
  label: string;
  isMultiSelect: boolean;
  options: Array<{ value: string; label: string }>;
};

function ConditionalFieldListEditor({ list, sources, disabled, onChange }: {
  list: ConditionalFieldList;
  sources: SegmentSource[];
  disabled: boolean;
  onChange: (list: ConditionalFieldList) => void;
}) {
  const selectable = sources.filter((source) => source.options.length);
  const updateEntries = (entries: ConditionalFieldList["entries"]) => onChange({ ...list, entries });
  const preview = formatSelectedOptionList(list.entries.map((entry) => entry.text), list.conjunction);
  return <fieldset disabled={disabled}>
    <legend>Bedingte Aufzählung im Fließtext</legend>
    <label>Text vor der Aufzählung<input value={list.prefix ?? ""} onChange={(event) => onChange({ ...list, prefix: event.target.value })} /></label>
    <label><input type="checkbox" checked={list.asParagraph ?? false} onChange={(event) => onChange({ ...list, asParagraph: event.target.checked || undefined })} />Als eigenen Absatz ausgeben</label>
    <label>Ersatztext, wenn kein Listeneintrag passt<input value={list.emptyFallback ?? ""} onChange={(event) => onChange({ ...list, emptyFallback: event.target.value || undefined })} /></label>
    <label>Verknüpfung<select value={list.conjunction ?? "and"} onChange={(event) => onChange({ ...list, conjunction: event.target.value === "or" ? "or" : "and" })}>
      <option value="and">und</option><option value="or">oder</option>
    </select></label>
    <label>Text nach der Aufzählung<input value={list.suffix ?? ""} onChange={(event) => onChange({ ...list, suffix: event.target.value })} /></label>
    {list.entries.map((entry, index) => {
      const source = selectable.find(({ id }) => id === entry.fieldId);
      const update = (next: typeof entry) => updateEntries(list.entries.map((current, position) => position === index ? next : current));
      const move = (offset: number) => {
        const entries = [...list.entries];
        [entries[index], entries[index + offset]] = [entries[index + offset], entries[index]];
        updateEntries(entries);
      };
      return <fieldset key={index}>
        <legend>Eintrag {index + 1}</legend>
        <label>Quellfeld<select value={entry.fieldId} onChange={(event) => {
          const next = selectable.find(({ id }) => id === event.target.value);
          update({ ...entry, fieldId: event.target.value, optionValue: next?.options[0]?.value ?? "" });
        }}><option value="">Feld wählen</option>{selectable.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Antwortwert<select value={entry.optionValue} onChange={(event) => update({ ...entry, optionValue: event.target.value })}>
          <option value="">Antwort wählen</option>{source?.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Textfragment<input value={entry.text} onChange={(event) => update({ ...entry, text: event.target.value })} /></label>
        <label><input type="checkbox" checked={entry.fallback ?? false} onChange={(event) => update({ ...entry, fallback: event.target.checked })} />Nur wenn kein regulärer Eintrag passt</label>
        {Boolean(entry.details?.length) && <label>Umgang mit Zusätzen<select value={entry.detailsMode ?? "append"} onChange={(event) => update({ ...entry, detailsMode: event.target.value as "append" | "replace" })}>
          <option value="append">An den Grundtext anhängen</option><option value="replace">Grundtext durch Zusätze ersetzen</option>
        </select></label>}
        {entry.details?.map((detail, detailIndex) => {
          const updateDetail = (next: typeof detail) => update({ ...entry, details: entry.details?.map((current, position) => position === detailIndex ? next : current) });
          const detailSource = sources.find(({ id }) => id === detail.fieldId);
          return <fieldset key={detailIndex}>
            <legend>Optionaler Zusatz {detailIndex + 1}</legend>
            <label>Zusatzfeld<select value={detail.fieldId} onChange={(event) => updateDetail({ ...detail, fieldId: event.target.value, optionValue: undefined, text: undefined })}>
              <option value="">Feld wählen</option>{sources.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <label>Zusatz bei<select value={detail.optionValue ?? ""} onChange={(event) => updateDetail({ ...detail, optionValue: event.target.value || undefined })}>
              <option value="">Jeder ausgefüllten Antwort (Antworttext)</option>{detailSource?.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            {detail.optionValue !== undefined && <label>Zusatzfragment<input value={detail.text ?? ""} onChange={(event) => updateDetail({ ...detail, text: event.target.value })} /></label>}
            <label>Text vor dem Zusatz<input value={detail.prefix ?? ""} onChange={(event) => updateDetail({ ...detail, prefix: event.target.value })} /></label>
            <label>Text nach dem Zusatz<input value={detail.suffix ?? ""} onChange={(event) => updateDetail({ ...detail, suffix: event.target.value })} /></label>
            <button type="button" onClick={() => update({ ...entry, details: entry.details?.filter((_, position) => position !== detailIndex) })}>Zusatz entfernen</button>
          </fieldset>;
        })}
        <button type="button" disabled={(entry.details?.length ?? 0) >= 12} onClick={() => update({ ...entry, details: [...(entry.details ?? []), { fieldId: "", prefix: " (", suffix: ")" }] })}>Zusatz hinzufügen</button>
        <button type="button" disabled={index === 0} onClick={() => move(-1)}>Nach oben</button>
        <button type="button" disabled={index === list.entries.length - 1} onClick={() => move(1)}>Nach unten</button>
        <button type="button" onClick={() => updateEntries(list.entries.filter((_, position) => position !== index))}>Eintrag entfernen</button>
      </fieldset>;
    })}
    <button type="button" disabled={!selectable.length || list.entries.length >= 32} onClick={() => updateEntries([...list.entries, { fieldId: "", optionValue: "", text: "" }])}>Eintrag hinzufügen</button>
    {preview && <p>Vorschau der Grundtexte: {list.prefix}{preview}{list.suffix}</p>}
  </fieldset>;
}

function DocumentationVariantOutputEditor({
  label,
  value,
  sources,
  optionTexts = {},
  disabled,
  useInstanceDefault = false,
  allowConditionalFieldList = false,
  onChange,
}: {
  label: string;
  value: PracticeDocumentationVariantOutputTextInput;
  sources: SegmentSource[];
  optionTexts?: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>>;
  disabled: boolean;
  useInstanceDefault?: boolean;
  allowConditionalFieldList?: boolean;
  onChange: (value: PracticeDocumentationVariantOutputTextInput) => void;
}) {
  const segments = value.documentationSegments ?? [];
  const hasText = Boolean(value.documentationText?.trim()) || segments.length > 0;
  const configuredOutputMode = value.outputMode ?? (hasText ? "text" : "unconfigured");
  const outputMode = configuredOutputMode === "unconfigured" && useInstanceDefault
    ? "inherit"
    : configuredOutputMode;
  const firstSourceId = sources[0]?.id ?? "";
  const updateTextOutput = (next: PracticeDocumentationVariantOutputTextInput) => onChange({
    ...next,
    outputMode: "text",
  });
  const updateSegment = (index: number, update: Partial<PracticeDocumentationSegmentInput>) => {
    updateTextOutput({
      ...value,
      documentationSegments: segments.map((segment, segmentIndex) => segmentIndex === index
        ? { ...segment, ...update } as PracticeDocumentationSegmentInput
        : segment),
    });
  };
  const addSegment = () => updateTextOutput({
    ...value,
    documentationSegments: [...segments, { kind: "text", text: "" }],
  });
  const removeSegment = (index: number) => updateTextOutput({
    ...value,
    documentationSegments: segments.filter((_, segmentIndex) => segmentIndex !== index),
  });

  return (
    <div style={{ display: "grid", gap: "0.35rem" }}>
      <label>{label} Status<select
        aria-label={`${label} Ausgabestatus`}
        value={outputMode}
        onChange={(event) => {
          if (event.target.value === "unconfigured" || event.target.value === "inherit") onChange({});
          else if (event.target.value === "none") onChange({ outputMode: "none" });
          else updateTextOutput(value);
        }}
        disabled={disabled}
      >
        {useInstanceDefault
          ? <option value="inherit">Standard übernehmen</option>
          : <option value="unconfigured">Noch nicht konfiguriert</option>}
        <option value="text">{useInstanceDefault ? "Individueller Text" : "Text vorhanden"}</option>
        <option value="none">{useInstanceDefault ? "Keine Ausgabe" : "Nicht relevant / keine Ausgabe"}</option>
      </select></label>
      {outputMode === "text" ? <>
        <label>{label}<textarea
          value={value.documentationText ?? ""}
          onChange={(event) => updateTextOutput({ ...value, documentationText: event.target.value })}
          rows={3}
          disabled={disabled}
        /></label>
        <details>
          <summary style={{ cursor: "pointer" }}>Zusammengesetzten Ausgabetext bearbeiten</summary>
          <div style={{ display: "grid", gap: "0.4rem", marginTop: "0.4rem" }}>
          {segments.map((segment, index) => {
            const conditionalSource = segment.kind === "conditional"
              ? sources.find((source) => source.id === segment.fieldId)
              : undefined;
            const optionListSource = segment.kind === "selectedOptionList"
              ? sources.find((source) => source.id === segment.fieldId)
              : undefined;
            const listOptions = optionListSource?.options ?? [];
            const missingListOptions = listOptions.filter((option) => {
              const output = optionTexts[optionListSource?.id ?? ""]?.[option.value];
              return !output || (output.outputMode !== "none" && output.outputMode !== "text" &&
                !output.documentationText?.trim() && !output.documentationSegments?.length);
            });
            const listFragments = listOptions.flatMap((option) => {
              const output = optionTexts[optionListSource?.id ?? ""]?.[option.value];
              if (!output || output.outputMode === "none") return [];
              const fragment = output.documentationText?.trim() || (output.documentationSegments ?? [])
                .map((nested) => nested.kind === "text" ? nested.text : "…")
                .join("").trim();
              return fragment ? [fragment] : [];
            });
            const listPreview = formatSelectedOptionList(listFragments.slice(0, 3));
            const previewText = segments.map((part) => part.kind === "text"
              ? part.text
              : part.kind === "answerRef"
                ? "…"
                : part.kind === "selectedOptionList"
                  ? listPreview || "…"
                  : part.kind === "conditional" ? part.segments.map((nested) => nested.kind === "text" ? nested.text : "…").join("") : "…"
            ).join("").trim();
            return <div key={index} style={{ display: "grid", gap: "0.35rem", borderBottom: "1px solid #ddd", paddingBottom: "0.4rem" }}>
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                <select
                  aria-label={`${label} Segmentart ${index + 1}`}
                  value={segment.kind}
                  onChange={(event) => {
                    const kind = event.target.value;
                    if (kind === "text") updateSegment(index, { kind: "text", text: "" });
                    else if (kind === "answerRef") updateSegment(index, { kind: "answerRef", fieldId: firstSourceId });
                    else if (kind === "selectedOptionList") {
                      const source = sources.find((candidate) => candidate.isMultiSelect);
                      updateSegment(index, { kind: "selectedOptionList", fieldId: source?.id ?? "" });
                    }
                    else if (kind === "conditionalFieldList") {
                      updateSegment(index, { kind: "conditionalFieldList", entries: [{ fieldId: "", optionValue: "", text: "" }] });
                    } else {
                      const source = sources.find((candidate) => candidate.options.length > 0);
                      updateSegment(index, {
                        kind: "conditional",
                        fieldId: source?.id ?? firstSourceId,
                        optionValue: source?.options[0]?.value ?? "",
                        segments: [{ kind: "text", text: "" }],
                      });
                    }

                  }}
                  disabled={disabled}
                >
                  <option value="text">Fester Text</option>
                  <option value="answerRef">Antwortreferenz</option>
                  {sources.some((source) => source.isMultiSelect) && <option value="selectedOptionList">Aufzählung im Fließtext</option>}
                  {sources.some((source) => source.options.length > 0) && <option value="conditional">Bedingung</option>}
                  {allowConditionalFieldList && sources.some((source) => source.options.length > 0) && <option value="conditionalFieldList">Bedingte Aufzählung im Fließtext</option>}
                </select>
                {segment.kind === "conditionalFieldList" && <ConditionalFieldListEditor list={segment} sources={sources} disabled={disabled} onChange={(list) => updateSegment(index, list)} />}
                {segment.kind === "text" && <input
                  aria-label={`${label} Textsegment ${index + 1}`}
                  value={segment.text}
                  onChange={(event) => updateSegment(index, { text: event.target.value })}
                  disabled={disabled}
                />}
                {segment.kind === "answerRef" && <select
                  aria-label={`${label} Referenzfeld ${index + 1}`}
                  value={segment.fieldId}
                  onChange={(event) => updateSegment(index, { fieldId: event.target.value })}
                  disabled={disabled}
                >{sources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}</select>}
                {segment.kind === "selectedOptionList" && <>
                  <select
                    aria-label={`${label} Mehrfachauswahlfeld ${index + 1}`}
                    value={segment.fieldId}
                    onChange={(event) => updateSegment(index, { fieldId: event.target.value })}
                    disabled={disabled}
                  >{sources.filter((source) => source.isMultiSelect).map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}</select>
                    <label>Text vor der Aufzählung<input
                      value={segment.prefix ?? ""}
                      onChange={(event) => updateSegment(index, { ...segment, prefix: event.target.value || undefined })}
                      disabled={disabled}
                    /></label>
                    <label>Text nach der Aufzählung<input
                      value={segment.suffix ?? ""}
                      onChange={(event) => updateSegment(index, { ...segment, suffix: event.target.value || undefined })}
                      disabled={disabled}
                    /></label>
                  <label>Ersatztext, wenn keine gültigen Fragmente vorliegen<input
                    value={segment.emptyFallback ?? ""}
                    onChange={(event) => updateSegment(index, { ...segment, emptyFallback: event.target.value || undefined })}
                    disabled={disabled}
                  /></label>
                  {missingListOptions.length > 0 && <p role="alert" className="text-error text-small" style={{ margin: 0 }}>
                    Für {missingListOptions.length} ausgewählte Option{missingListOptions.length === 1 ? " fehlt" : "en fehlen"} noch Varianten-Ausgabetexte oder eine ausdrückliche Ausschlussmarkierung.
                  </p>}
                  <p className="text-muted text-small" style={{ margin: 0 }}>
                    Vorschau: {previewText || "Der Satz erscheint nur, wenn mindestens ein Fragment ausgegeben wird."}
                  </p>
                </>}
                {segment.kind === "conditional" && <>
                  <select
                    aria-label={`${label} Bedingungsfeld ${index + 1}`}
                    value={segment.fieldId}
                    onChange={(event) => {
                      const source = sources.find((candidate) => candidate.id === event.target.value);
                      updateSegment(index, { fieldId: event.target.value, optionValue: source?.options[0]?.value ?? "" });
                    }}
                    disabled={disabled}
                  >{sources.filter((source) => source.options.length > 0).map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}</select>
                  <select
                    aria-label={`${label} Bedingungswert ${index + 1}`}
                    value={segment.optionValue}
                    onChange={(event) => updateSegment(index, { optionValue: event.target.value })}
                    disabled={disabled}
                  >{(conditionalSource?.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                  {segment.segments.map((nested, nestedIndex) => <span key={nestedIndex} style={{ display: "inline-flex", gap: "0.25rem" }}>
                    <select
                      aria-label={`${label} Bedingungssegmentart ${index + 1}.${nestedIndex + 1}`}
                      value={nested.kind}
                      onChange={(event) => updateSegment(index, {
                        segments: segment.segments.map((current, currentIndex) => currentIndex !== nestedIndex ? current : event.target.value === "text"
                          ? { kind: "text", text: "" }
                          : { kind: "answerRef", fieldId: firstSourceId }),
                      })}
                      disabled={disabled}
                    ><option value="text">Fester Text</option><option value="answerRef">Antwortreferenz</option></select>
                    {nested.kind === "text" ? <input
                      aria-label={`${label} Bedingungstext ${index + 1}.${nestedIndex + 1}`}
                      value={nested.text}
                      onChange={(event) => updateSegment(index, { segments: segment.segments.map((current, currentIndex) => currentIndex === nestedIndex ? { ...current, text: event.target.value } as PracticeDocumentationSegmentInput : current) })}
                      disabled={disabled}
                    /> : <select
                      aria-label={`${label} Bedingungsreferenz ${index + 1}.${nestedIndex + 1}`}
                      value={nested.fieldId}
                      onChange={(event) => updateSegment(index, { segments: segment.segments.map((current, currentIndex) => currentIndex === nestedIndex ? { ...current, fieldId: event.target.value } as PracticeDocumentationSegmentInput : current) })}
                      disabled={disabled}
                    >{sources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}</select>}
                    <button type="button" onClick={() => updateSegment(index, { segments: segment.segments.filter((_, currentIndex) => currentIndex !== nestedIndex) })} disabled={disabled}>Entfernen</button>
                  </span>)}
                  <button type="button" onClick={() => updateSegment(index, { segments: [...segment.segments, { kind: "text", text: "" }] })} disabled={disabled}>Bedingungssegment hinzufügen</button>
                </>}
                <button type="button" onClick={() => removeSegment(index)} disabled={disabled}>Segment entfernen</button>
              </div>
            </div>;
          })}
            <button type="button" onClick={addSegment} disabled={disabled}>Segment hinzufügen</button>
          </div>
        </details>
      </> : <p className="text-muted text-small" style={{ margin: 0 }}>
        {outputMode === "none"
          ? "Die Antwort bleibt gespeichert, erzeugt hier aber keinen Text."
          : "Für diese Ausgabe fehlt noch eine redaktionelle Festlegung."}
      </p>}
    </div>
  );
}

const TYPE_LABELS: Record<PracticeDocumentationBlockType, string> = {
  text: "Freitext",
  paragraph: "Festtext",
  selection: "Auswahl",
  measurement: "Messwert",
  list: "Auswahlblock",
  hint: "Hinweis",
  repeatable: "Detailblock",
  month: "Monat/Jahr",
};

const TYPE_HELP: Record<PracticeDocumentationBlockType, string> = {
  text: "Nur Ihre Eingabe erscheint im Dokument, ohne Überschrift.",
  paragraph: "Wird ohne Eingabefeld als normaler Text ausgegeben.",
  selection: "Eine Auswahl mit einem eigenen Ausgabetext je Option.",
  measurement: "Ein Zahlenwert mit optionaler Einheit.",
  list: "Fester Einleitungssatz mit ausgewählten Punkten darunter.",
  hint: "Ihre Eingabe erscheint mit ‚Hinweis:‘ hervorgehoben.",
  repeatable: "Für wiederholende Angaben wie Fachrichtung, Praxis und Adresse; kompakt und eingerückt.",
  month: "Eine Monats- und Jahresangabe.",
};

const TYPE_PURPOSE: Record<PracticeDocumentationBlockType, string> = {
  text: "Nur Ihre Eingabe erscheint im Dokument, ohne Überschrift.",
  paragraph: "Wird ohne Eingabe als normaler Text ausgegeben.",
  selection: "Eine Auswahl mit einem eigenen Ausgabetext je Option.",
  measurement: "Ein Zahlenwert mit optionaler Einheit.",
  list: "Fester Einleitungssatz mit ausgewählten Punkten darunter.",
  hint: "Ihre Eingabe erscheint hervorgehoben als ‚Hinweis: …‘.",
  repeatable: "Für strukturierte wiederholbare Angaben; kompakt und eingerückt.",
  month: "Eine Monats- und Jahresangabe.",
};

function blockInputRequired(block: BlockRow): boolean {
  return block.definition.visibleType !== "paragraph" && block.definition.questions[0]?.required === true;
}

function blockOutputDetails(block: BlockRow): string[] {
  const question = block.definition.questions[0];
  if (!question) return [];
  if (block.definition.visibleType === "paragraph") return [question.documentationText ?? question.text];
  if (block.definition.visibleType === "repeatable") return (question.groupSchema ?? []).map((field) => field.label);
  return (question.options ?? []).map((option) => typeof option === "string" ? option : option.label);
}

const emptyDraft = (): Draft => ({
  title: "",
  blockType: "text",
  documentationItemType: "bodyText",
  text: "",
  helperText: "",
  unit: "",
  required: false,
  sharedDocumentationText: "",
  documentationSegments: [],
  options: [newDocumentationOption(), newDocumentationOption()],
  additionalFields: [],
  allowedTemplateCategories: ["documentation"],
  outputVariants: {},
});

function newDocumentationOption(): PracticeDocumentationOptionInput {
  return { value: `option_${crypto.randomUUID()}`, label: "", documentationText: "" };
}

function newAdditionalField(): PracticeDocumentationAdditionalFieldInput {
  return {
    id: `field_${crypto.randomUUID()}`,
    label: "",
    type: "text",
    required: false,
    showForOptionValues: [],
  };
}

function newFieldOption(): PracticeDocumentationFieldOptionInput {
  return { value: `option_${crypto.randomUUID()}`, label: "" };
}

function additionalFieldOutputOptions(field: PracticeDocumentationAdditionalFieldInput): Array<{ value: string; label: string }> {
  if (field.type === "select" || field.type === "multi_select") return field.options ?? [];
  if (field.type === "yes_no") return [{ value: "ja", label: "Ja" }, { value: "nein", label: "Nein" }];
  if (field.type === "checkbox") return [{ value: "ja", label: "Ja" }];
  return [];
}

export default function DocumentationLibraryClient({
  initialBlocks,
  initialTemplates = [],
  standardPackageInstalled = false,
  geriatricCheckInstalled = false,
  functionalSupportStandardInstalled = false,
}: {
  initialBlocks: BlockRow[];
  initialTemplates?: TemplateRow[];
  standardPackageInstalled?: boolean;
  geriatricCheckInstalled?: boolean;
  functionalSupportStandardInstalled?: boolean;
}) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [functionalSupportNotice, setFunctionalSupportNotice] = useState<string | null>(null);
  const [geriatricCheckNotice, setGeriatricCheckNotice] = useState<string | null>(null);
  const editorFormRef = useRef<HTMLFormElement>(null);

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
    setDraft(emptyDraft());
    setError(null);
  }

  function startEdit(row: BlockRow) {
    if (row.isSystem) return;
    const question = row.definition.questions[0];
    const rules = row.definition.block.conditionalRules ?? [];
    const fieldIdForQuestion = new Map(row.definition.questions.slice(1).map((candidate) => [candidate.id, candidate.id]));
    const mapDocumentationSegment = (segment: DocumentationSegment): PracticeDocumentationSegmentInput => {
      if (segment.kind === "conditionalFieldList") return mapConditionalFieldList(segment, (id) => id === question.id ? "__primary" : fieldIdForQuestion.get(id) ?? id);
      if (segment.kind === "text") return segment;
      if (segment.kind === "answerRef") return {
        kind: "answerRef",
        fieldId: segment.questionId === question.id ? "__primary" : fieldIdForQuestion.get(segment.questionId) ?? segment.questionId,
      };
      if (segment.kind === "selectedOptionList") return {
        kind: "selectedOptionList",
        fieldId: segment.questionId === question.id ? "__primary" : fieldIdForQuestion.get(segment.questionId) ?? segment.questionId,
        ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
        ...(segment.prefix ? { prefix: segment.prefix } : {}),
        ...(segment.suffix ? { suffix: segment.suffix } : {}),
        ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
      };
      return {
        kind: "conditional",
        fieldId: segment.questionId === question.id ? "__primary" : fieldIdForQuestion.get(segment.questionId) ?? segment.questionId,
        optionValue: segment.optionValue,
        segments: segment.segments.map(mapDocumentationSegment),
      };
    };
    const mapRepeatableDocumentationSegment = (segment: RepeatableDocumentationSegment): PracticeDocumentationSegmentInput => {
      if (segment.kind === "conditionalFieldList") return segment;
      if (segment.kind === "text") return segment;
      if (segment.kind === "fieldRef") return { kind: "answerRef", fieldId: segment.fieldKey };
      if (segment.kind === "selectedOptionList") return {
        kind: "selectedOptionList",
        fieldId: segment.fieldKey,
        ...(segment.conjunction ? { conjunction: segment.conjunction } : {}),
        ...(segment.prefix ? { prefix: segment.prefix } : {}),
        ...(segment.suffix ? { suffix: segment.suffix } : {}),
        ...(segment.emptyFallback ? { emptyFallback: segment.emptyFallback } : {}),
      };
      return {
        kind: "conditional",
        fieldId: segment.fieldKey,
        optionValue: segment.optionValue,
        segments: segment.segments.map(mapRepeatableDocumentationSegment),
      };
    };
    setEditingId(row.id);
    setDraft({
      title: row.title,
      blockType: row.definition.visibleType,
      documentationItemType: row.definition.block.documentationItemType === "listItem" ? "listItem" : "bodyText",
      text: question.documentationText ?? question.text,
      helperText: question.helperText ?? "",
      unit: question.unit ?? "",
      required: question.required,
      sharedDocumentationText: question.sharedDocumentationText ?? "",
      documentationSegments: question.documentationSegments?.map(mapDocumentationSegment) ?? [],
      options: (question.options ?? []).map((option) => typeof option === "string"
        ? { label: option, documentationText: option }
        : { value: option.value, label: option.label, documentationText: option.documentationText ?? option.label, documentationSegments: option.documentationSegments?.map(mapDocumentationSegment) }),
      additionalFields: row.definition.visibleType === "repeatable"
        ? (question.groupSchema ?? []).map((field) => ({
          id: field.key,
          label: field.label,
          type: field.type,
          ...(field.options ? { options: field.options.filter((option): option is Exclude<typeof option, string> => typeof option !== "string").map((option) => ({ value: option.value, label: option.label })) } : {}),
          required: field.required,
          ...(field.conditionalOn ? { showForFieldId: field.conditionalOn } : {}),
          showForOptionValues: field.conditionalValues ?? (field.conditionalValue ? [field.conditionalValue] : []),
          ...(field.maxLength ? { maxLength: field.maxLength } : {}),
          ...(field.helperText ? { helperText: field.helperText } : {}),
          ...(field.disclosureLabel ? { disclosureLabel: field.disclosureLabel } : {}),
          ...(field.documentationText ? { documentationText: field.documentationText } : {}),
          ...(field.documentationSegments ? { documentationSegments: field.documentationSegments.map(mapRepeatableDocumentationSegment) } : {}),
        }))
        : row.definition.questions.slice(1).map((fieldQuestion) => {
        const rule = rules.find((candidate) => candidate.action === "showQuestion" && candidate.targetId === fieldQuestion.id && !("mode" in candidate.condition) && candidate.condition.target.kind === "question");
        const sourceQuestionId = rule && !("mode" in rule.condition) && rule.condition.target.kind === "question" ? rule.condition.target.questionId : question.id;
        return {
          id: fieldQuestion.id,
          label: fieldQuestion.text,
          type: fieldQuestion.type === "date" || fieldQuestion.type === "time" || fieldQuestion.type === "month" || fieldQuestion.type === "number" || fieldQuestion.type === "textarea" || fieldQuestion.type === "select" || fieldQuestion.type === "multi_select" || fieldQuestion.type === "yes_no" || fieldQuestion.type === "confirmation" ? fieldQuestion.type === "confirmation" ? "checkbox" : fieldQuestion.type : "text",
          ...(fieldQuestion.type === "select" ? { options: (fieldQuestion.options ?? []).filter((option): option is Exclude<typeof option, string> => typeof option !== "string").map((option) => ({ value: option.value, label: option.label })) } : {}),
          required: fieldQuestion.required,
          showForOptionValues: rules.filter((candidate) => candidate.action === "showQuestion" && candidate.targetId === fieldQuestion.id && !("mode" in candidate.condition) && candidate.condition.target.kind === "question" && candidate.condition.target.questionId === sourceQuestionId && typeof candidate.condition.value === "string").map((candidate) => !("mode" in candidate.condition) ? String(candidate.condition.value) : ""),
          ...(sourceQuestionId !== question.id ? { showForFieldId: sourceQuestionId } : {}),
          ...(fieldQuestion.maxLength ? { maxLength: fieldQuestion.maxLength } : {}),
          ...(fieldQuestion.unit ? { unit: fieldQuestion.unit } : {}),
          ...(fieldQuestion.helperText ? { helperText: fieldQuestion.helperText } : {}),
        };
      }),
      allowedTemplateCategories: row.definition.allowedTemplateCategories ?? ["documentation"],
      outputVariants: row.definition.outputVariants ?? {},
    });
    setError(null);
  }

  const editingBlock = initialBlocks.find((block) => block.id === editingId);
  const blockById = new Map(initialBlocks.map((block) => [block.id, block]));
  const referencedBlockIds = new Set(initialTemplates.flatMap((template) => template.placements.map((placement) => placement.blockId)));
  const additionalBlocks = initialBlocks.filter((block) => block.isActive && !referencedBlockIds.has(block.id));
  const variantSegmentSources: SegmentSource[] = [
    {
      id: "__primary",
      label: "Primäre Frage",
      isMultiSelect: draft.blockType === "list",
      options: draft.options.map((option) => ({ value: option.value ?? option.label, label: option.label })),
    },
    ...draft.additionalFields.map((field, index) => ({
      id: field.id ?? `__new_${index}`,
      label: field.label || "Unbenannte Zusatzangabe",
      isMultiSelect: field.type === "multi_select",
      options: field.options ?? [],
    })),
  ];
  const repeatableVariantSegmentSources: SegmentSource[] = draft.additionalFields.map((field, index) => ({
    id: field.id ?? `__new_${index}`,
    label: field.label || "Unbenannte Zusatzangabe",
    isMultiSelect: field.type === "multi_select",
    options: additionalFieldOutputOptions(field),
  }));

  function renderBlock(block: BlockRow, key: string) {
    const usages = block.usedInTemplates ?? [];
    const outputDetails = blockOutputDetails(block);
    return <details key={key} style={{ border: "1px solid #ddd", padding: "0.65rem" }}>
      <summary style={{ cursor: "pointer" }}>
        <strong>{block.title}</strong>{block.isSystem && <span className="text-muted text-small"> · Zentraler Systembaustein · schreibgeschützt</span>} · {TYPE_LABELS[block.definition.visibleType]} · Eingabe erforderlich: {blockInputRequired(block) ? "ja" : "nein"} · {usages.length > 0 ? `Verwendet in ${usages.length} Vorlage${usages.length === 1 ? "" : "n"}` : "Noch nicht verwendet"}
      </summary>
      <div style={{ display: "grid", gap: "0.35rem", marginTop: "0.6rem" }}>
        <p style={{ margin: 0 }}>{TYPE_PURPOSE[block.definition.visibleType]}</p>
        <p className="text-muted text-small" style={{ margin: 0 }}>{block.isActive ? "Aktiv" : "Inaktiv"}</p>
        {outputDetails.length > 0 && <div><strong>Ausgabe:</strong><ul>{outputDetails.map((detail, index) => <li key={`${key}-detail-${index}`}>{detail}</li>)}</ul></div>}
        {usages.length > 0 && <div><strong>Vorlagen:</strong><ul>{usages.map((template) => <li key={template.id}>{template.name}</li>)}</ul></div>}
        {usages.length > 0 && <p role="note" className="text-muted" style={{ margin: 0 }}>Änderungen an diesem Baustein betreffen die aufgeführten Vorlagen.</p>}
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {!block.isSystem && <button type="button" onClick={() => startEdit(block)} disabled={busy}>Bearbeiten</button>}
          <button type="button" onClick={() => void duplicateBlock(block)} disabled={busy}>Duplizieren</button>
          {block.isActive && <button type="button" onClick={() => void deactivate(block.id)} disabled={busy}>Deaktivieren</button>}
          <button type="button" onClick={() => void deleteBlock(block)} disabled={busy}>Löschen</button>
        </div>
      </div>
    </details>;
  }

  function changeType(blockType: PracticeDocumentationBlockType) {
    setDraft((current) => ({
      ...emptyDraft(),
      title: current.title,
      blockType,
      documentationItemType: blockType === "list" ? "listItem" : "bodyText",
      allowedTemplateCategories: current.allowedTemplateCategories,
    }));
  }

  function toggleCategory(category: PracticeDocumentationTemplateCategory) {
    setDraft((current) => {
      const selected = current.allowedTemplateCategories.includes(category);
      const next = selected
        ? current.allowedTemplateCategories.filter((candidate) => candidate !== category)
        : [...current.allowedTemplateCategories, category];
      return { ...current, allowedTemplateCategories: next.length > 0 ? next : [category] };
    });
  }

  function updateOption(index: number, update: Partial<PracticeDocumentationOptionInput>) {
    setDraft((current) => ({
      ...current,
      options: current.options.map((option, optionIndex) => optionIndex === index ? { ...option, ...update } : option),
    }));
  }

  function removeOption(sourceFieldId: string, optionValue: string) {
    const result = removePracticeDocumentationOption(draft, sourceFieldId, optionValue);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDraft((current) => ({ ...current, ...result.value }));
    setError(null);
  }

  function updateField(index: number, update: Partial<PracticeDocumentationAdditionalFieldInput>) {
    const currentField = draft.additionalFields[index];
    const oldFieldId = currentField?.id;
    const newFieldId = update.id;
    if (newFieldId && oldFieldId && newFieldId !== oldFieldId) {
      const result = renamePracticeDocumentationAdditionalField(draft, oldFieldId, newFieldId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDraft((current) => {
        const latestField = current.additionalFields[index];
        if (latestField?.id !== oldFieldId) return current;
        const latest = renamePracticeDocumentationAdditionalField(current, oldFieldId, newFieldId);
        if (!latest.ok) return current;
        return {
          ...current,
          ...latest.value,
          additionalFields: latest.value.additionalFields.map((field, fieldIndex) =>
            fieldIndex === index ? { ...field, ...update } : field),
        };
      });
      setError(null);
      return;
    }
    setDraft((current) => ({
      ...current,
      additionalFields: current.additionalFields.map((field, fieldIndex) => fieldIndex === index ? { ...field, ...update } : field),
    }));
  }

  function removeAdditionalField(fieldId: string) {
    const result = removePracticeDocumentationAdditionalField(draft, fieldId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDraft((current) => ({ ...current, ...result.value }));
    setError(null);
  }

  function setVariantEnabled(variantId: string, enabled: boolean) {
    setDraft((current) => {
      const outputVariants = { ...current.outputVariants };
      if (enabled) {
        if (!outputVariants[variantId]) {
          outputVariants[variantId] = current.blockType === "repeatable"
            ? { repeatableGroups: { __primary: { inheritInstanceTexts: true } } }
            : {};
        }
      } else {
        delete outputVariants[variantId];
      }
      return { ...current, outputVariants };
    });
  }

  function updateVariant(variantId: string, update: Partial<PracticeDocumentationOutputVariantInput>) {
    setDraft((current) => ({
      ...current,
      outputVariants: {
        ...current.outputVariants,
        [variantId]: { ...(current.outputVariants[variantId] ?? {}), ...update },
      },
    }));
  }

  function updateVariantField(
    variantId: string,
    mapName: "fieldTexts" | "optionTexts",
    fieldId: string,
    optionValue: string | null,
    output: PracticeDocumentationVariantOutputTextInput,
  ) {
    setDraft((current) => {
      const variant = current.outputVariants[variantId] ?? {};
      if (mapName === "fieldTexts") {
        return {
          ...current,
          outputVariants: {
            ...current.outputVariants,
            [variantId]: { ...variant, fieldTexts: { ...variant.fieldTexts, [fieldId]: output } },
          },
        };
      }
      const fieldOptions = variant.optionTexts?.[fieldId] ?? {};
      return {
        ...current,
        outputVariants: {
          ...current.outputVariants,
          [variantId]: {
            ...variant,
            optionTexts: {
              ...variant.optionTexts,
              [fieldId]: { ...fieldOptions, [optionValue ?? ""]: output },
            },
          },
        },
      };
    });
  }

  function updateRepeatableVariantField(
    variantId: string,
    mapName: "fieldTexts" | "optionTexts",
    fieldId: string,
    optionValue: string | null,
    output: PracticeDocumentationVariantOutputTextInput,
  ) {
    setDraft((current) => {
      const variant = current.outputVariants[variantId] ?? {};
      const group = variant.repeatableGroups?.__primary ?? {};
      if (mapName === "fieldTexts") {
        const fieldTexts = { ...group.fieldTexts };
        if (Object.keys(output).length === 0) delete fieldTexts[fieldId];
        else fieldTexts[fieldId] = output;
        return {
          ...current,
          outputVariants: {
            ...current.outputVariants,
            [variantId]: {
              ...variant,
              repeatableGroups: {
                ...variant.repeatableGroups,
                __primary: { ...group, fieldTexts },
              },
            },
          },
        };
      }
      if (optionValue === null) return current;
      const fieldOptions = { ...group.optionTexts?.[fieldId] };
      if (Object.keys(output).length === 0) delete fieldOptions[optionValue];
      else fieldOptions[optionValue] = output;
      const optionTexts = { ...group.optionTexts };
      if (Object.keys(fieldOptions).length === 0) delete optionTexts[fieldId];
      else optionTexts[fieldId] = fieldOptions;
      return {
        ...current,
        outputVariants: {
          ...current.outputVariants,
          [variantId]: {
            ...variant,
            repeatableGroups: {
              ...variant.repeatableGroups,
              __primary: { ...group, optionTexts },
            },
          },
        },
      };
    });
  }

  function updateRepeatableVariantItemType(
    variantId: string,
    itemType: NonNullable<PracticeDocumentationOutputVariantInput["repeatableGroups"]>[string]["itemType"] | undefined,
  ) {
    setDraft((current) => {
      const variant = current.outputVariants[variantId] ?? {};
      const group = variant.repeatableGroups?.__primary ?? {};
      return {
        ...current,
        outputVariants: {
          ...current.outputVariants,
          [variantId]: {
            ...variant,
            repeatableGroups: {
              ...variant.repeatableGroups,
              __primary: { ...group, ...(itemType ? { itemType } : { itemType: undefined }) },
            },
          },
        },
      };
    });
  }

  function updateRepeatableVariantDefaults(variantId: string, inheritInstanceTexts: boolean) {
    setDraft((current) => {
      const variant = current.outputVariants[variantId] ?? {};
      const group = variant.repeatableGroups?.__primary ?? {};
      const nextGroup = { ...group };
      if (inheritInstanceTexts) nextGroup.inheritInstanceTexts = true;
      else delete nextGroup.inheritInstanceTexts;
      return {
        ...current,
        outputVariants: {
          ...current.outputVariants,
          [variantId]: {
            ...variant,
            repeatableGroups: { ...variant.repeatableGroups, __primary: nextGroup },
          },
        },
      };
    });
  }

  function toggleRepeatableGroupingField(variantId: string, fieldId: string, checked: boolean) {
    setDraft((current) => {
      const variant = current.outputVariants[variantId] ?? {};
      const group = variant.repeatableGroups?.__primary ?? {};
      const previous = group.groupByFieldKeys ?? [];
      const keys = checked ? [...previous.filter((key) => key !== fieldId), fieldId] : previous.filter((key) => key !== fieldId);
      return {
        ...current,
        outputVariants: {
          ...current.outputVariants,
          [variantId]: {
            ...variant,
            repeatableGroups: { ...variant.repeatableGroups, __primary: { ...group, groupByFieldKeys: keys.length ? keys : undefined } },
          },
        },
      };
    });
  }

  function updateOptionSegment(optionIndex: number, segmentIndex: number, update: Partial<PracticeDocumentationSegmentInput>) {
    setDraft((current) => ({
      ...current,
      options: current.options.map((option, index) => {
        if (index !== optionIndex) return option;
        const segments = option.documentationSegments ?? [];
        return { ...option, documentationSegments: segments.map((segment, currentIndex) => currentIndex === segmentIndex ? { ...segment, ...update } as PracticeDocumentationSegmentInput : segment) };
      }),
    }));
  }

  function updateConditionalSegment(optionIndex: number, segmentIndex: number, nestedIndex: number, update: Partial<PracticeDocumentationSegmentInput>) {
    setDraft((current) => ({
      ...current,
      options: current.options.map((option, index) => {
        if (index !== optionIndex) return option;
        const segments = option.documentationSegments ?? [];
        return { ...option, documentationSegments: segments.map((segment, currentIndex) => currentIndex === segmentIndex && segment.kind === "conditional" ? { ...segment, segments: segment.segments.map((nested, currentNestedIndex) => currentNestedIndex === nestedIndex ? { ...nested, ...update } as PracticeDocumentationSegmentInput : nested) } : segment) };
      }),
    }));
  }

  function updateDocumentationSegment(segmentIndex: number, update: Partial<PracticeDocumentationSegmentInput>) {
    setDraft((current) => ({
      ...current,
      documentationSegments: current.documentationSegments.map((segment, index) => index === segmentIndex
        ? { ...segment, ...update } as PracticeDocumentationSegmentInput
        : segment),
    }));
  }

  function updateDocumentationConditionalSegment(segmentIndex: number, nestedIndex: number, update: Partial<PracticeDocumentationSegmentInput>) {
    setDraft((current) => ({
      ...current,
      documentationSegments: current.documentationSegments.map((segment, index) => index === segmentIndex && segment.kind === "conditional"
        ? { ...segment, segments: segment.segments.map((nested, currentNestedIndex) => currentNestedIndex === nestedIndex ? { ...nested, ...update } as PracticeDocumentationSegmentInput : nested) }
        : segment),
    }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        editingId ? `/api/practice/documentation-library/${editingId}` : "/api/practice/documentation-library",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        },
      );
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Dokumentationsbaustein konnte nicht gespeichert werden.");
        return;
      }
      reset();
      router.refresh();
    } catch {
      setError("Dokumentationsbaustein konnte nicht gespeichert werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(id: string) {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/practice/documentation-library/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: false }),
    });
    const result = await response.json() as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !result.ok) {
      setError(result.error ?? "Dokumentationsbaustein konnte nicht deaktiviert werden.");
      return;
    }
    if (editingId === id) reset();
    router.refresh();
  }

  async function duplicateBlock(block: BlockRow) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/practice/documentation-library/${block.id}`, { method: "POST" });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Dokumentationsbaustein konnte nicht dupliziert werden.");
        return;
      }
      router.refresh();
    } catch {
      setError("Dokumentationsbaustein konnte nicht dupliziert werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteBlock(block: BlockRow) {
    if (!window.confirm(`Baustein „${block.title}“ wirklich dauerhaft löschen?`)) return;
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/practice/documentation-library/${block.id}`, { method: "DELETE" });
    const result = await response.json() as { ok?: boolean; error?: string };
    setBusy(false);
    if (!response.ok || !result.ok) {
      setError(result.error ?? "Dokumentationsbaustein konnte nicht gelöscht werden.");
      return;
    }
    if (editingId === block.id) reset();
    router.refresh();
  }

  async function importProfileBlocks() {
    setBusy(true);
    setError(null);
    try {
      for (const block of PRACTICE_DOCUMENTATION_PROFILE_BLOCKS) {
        const response = await fetch("/api/practice/documentation-library", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(block),
        });
        const result = await response.json() as { ok?: boolean; error?: string };
        if (!response.ok || !result.ok) throw new Error(result.error ?? "Steckbriefbaustein konnte nicht angelegt werden.");
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Steckbriefbausteine konnten nicht angelegt werden.");
    } finally {
      setBusy(false);
    }
  }

  async function importFindingReviewStandard() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/practice/documentation-library/finding-review", {
        method: "POST",
      });
      const result = await response.json() as { ok?: boolean; status?: string; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Standardvorlage konnte nicht übernommen werden.");
        return;
      }
      setNotice(result.status === "already_installed"
        ? "Die Standardvorlage ist bereits vorhanden. Vorhandene Inhalte wurden nicht geändert."
        : "Die Standardvorlage wurde in diese Praxisbibliothek übernommen.");
      router.refresh();
    } catch {
      setError("Standardvorlage konnte nicht übernommen werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function manageGeriatricCheck(replace: boolean) {
    setBusy(true);
    setGeriatricCheckNotice(null);
    const url = "/api/practice/documentation-library/geriatric-check";
    try {
      let confirmation: string | undefined;
      if (replace) {
        const response = await fetch(url, { cache: "no-store" });
        const preview = await response.json() as { ok?: boolean; confirmation?: string; templateName?: string; error?: string };
        if (!response.ok || !preview.ok || !preview.confirmation) {
          setGeriatricCheckNotice(preview.error ?? "Die Ersetzung konnte nicht geprüft werden.");
          return;
        }
        if (!window.confirm(`„${preview.templateName}“ und die zugehörigen Standardbausteine werden durch die zentrale Fassung ersetzt. Bereits gestartete Sitzungen und andere Vorlagen bleiben unverändert.\n\nJetzt ausdrücklich ersetzen?`)) return;
        confirmation = preview.confirmation;
      }
      const response = await fetch(url, confirmation
        ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation }) }
        : { method: "POST" });
      const result = await response.json() as { ok?: boolean; status?: string; error?: string };
      if (!response.ok || !result.ok) {
        setGeriatricCheckNotice(result.error ?? "Das Geriatriepaket konnte nicht gespeichert werden.");
        return;
      }
      setGeriatricCheckNotice(replace ? "Das Geriatriepaket wurde ersetzt. Bereits gestartete Sitzungen bleiben unverändert."
        : result.status === "already_installed" ? "Das Geriatriepaket ist bereits vorhanden. Nichts wurde geändert."
          : "Das Geriatriepaket wurde in die Praxisbibliothek übernommen.");
      router.refresh();
    } catch {
      setGeriatricCheckNotice("Das Geriatriepaket konnte nicht gespeichert werden. Bitte prüfen Sie die Verbindung.");
    } finally {
      setBusy(false);
    }
  }

  async function importFunctionalSupportStandard() {
    setBusy(true);
    setError(null);
    setFunctionalSupportNotice(null);
    try {
      const response = await fetch("/api/practice/documentation-library/functional-support", {
        method: "POST",
      });
      const result = await response.json() as { ok?: boolean; status?: string; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Standardvorlage konnte nicht übernommen werden.");
        return;
      }
      setFunctionalSupportNotice(result.status === "already_installed"
        ? "Die Standardvorlage ist bereits vorhanden. Vorhandene Inhalte wurden nicht geändert."
        : "Die Standardvorlage wurde in diese Praxisbibliothek übernommen.");
      router.refresh();
    } catch {
      setError("Standardvorlage konnte nicht übernommen werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function updateFunctionalSupportStandard() {
    setBusy(true);
    setError(null);
    setFunctionalSupportNotice(null);
    try {
      const url = "/api/practice/documentation-library/functional-support";
      const previewResponse = await fetch(url, { cache: "no-store" });
      const preview = await previewResponse.json() as {
        ok?: boolean; status?: string; error?: string; confirmation?: string; affectedTemplates?: Array<{ name: string }>;
      };
      if (!previewResponse.ok || !preview.ok) {
        setError(preview.error ?? "Paketaktualisierung konnte nicht geprüft werden.");
        return;
      }
      if (preview.status === "already_up_to_date") {
        setFunctionalSupportNotice("Das Standardpaket ist bereits aktuell.");
        return;
      }
      if (preview.status !== "ready" || !preview.confirmation || !preview.affectedTemplates) {
        setError("Paketaktualisierung konnte nicht geprüft werden.");
        return;
      }
      const usages = preview.affectedTemplates.length > 0
        ? `\n\nWeitere Vorlagen, die künftig die aktualisierten Bausteine verwenden:\n${preview.affectedTemplates.map(({ name }) => `- ${name}`).join("\n")}`
        : "\n\nKeine weiteren Vorlagen verwenden diese Bausteine.";
      if (!window.confirm("Die zentralen Bausteine werden vollständig aktualisiert. Vorlageneinstellungen und bereits begonnene Vorgänge bleiben unverändert." +
        usages + "\n\nStandardpaket jetzt aktualisieren?")) return;
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: preview.confirmation }),
      });
      const result = await response.json() as { ok?: boolean; status?: string; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Standardpaket konnte nicht aktualisiert werden.");
        return;
      }
      setFunctionalSupportNotice(result.status === "already_up_to_date"
        ? "Das Standardpaket ist bereits aktuell."
        : "Das Standardpaket wurde aktualisiert.");
      router.refresh();
    } catch {
      setError("Standardpaket konnte nicht aktualisiert werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function replaceFindingReviewStandard() {
    const confirmed = window.confirm(
      "Das zentrale Standardpaket mit den beiden Vorlagen und den zugehörigen Standardbausteinen wird in dieser Praxis ersetzt. " +
      "Vorlagen mit den beiden Standardnamen werden aktualisiert; andere eigene Vorlagen werden nicht geändert. Bestehende Änderungen an den Standardvorlagen und ihren Standardbausteinen gehen verloren. " +
      "Bei einer gemeinsamen Nutzung von Standardbausteinen in anderen Vorlagen wird der Vorgang vollständig abgebrochen. " +
      "Bereits gestartete Sitzungen behalten ihren eingefrorenen Stand. Möchten Sie das Standardpaket jetzt ausdrücklich ersetzen?",
    );
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/practice/documentation-library/finding-review", { method: "PUT" });
      const result = await response.json() as { ok?: boolean; status?: string; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Standardpaket konnte nicht ersetzt werden.");
        return;
      }
      setNotice("Das zentrale Standardpaket mit beiden Vorlagen wurde ersetzt. Bereits gestartete Sitzungen bleiben unverändert.");
      router.refresh();
    } catch {
      setError("Standardpaket konnte nicht ersetzt werden. Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div>
        <button type="button" onClick={() => window.location.assign("/api/practice/documentation-library/pdf")}>
          Übersicht als PDF
        </button>
      </div>
      <section>
        <h2>Vorlagen</h2>
        {initialTemplates.length === 0 ? <p className="text-muted">Noch keine aktiven Vorlagen angelegt.</p> : (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {initialTemplates.map((template) => <details key={template.id} open>
              <summary style={{ cursor: "pointer", fontWeight: 700 }}>{template.name} ({template.placements.length})</summary>
              <div style={{ display: "grid", gap: "0.5rem", marginTop: "0.5rem" }}>
                {template.placements.map((placement) => {
                  const block = blockById.get(placement.blockId);
                  return block ? renderBlock(block, `${template.id}-${placement.blockId}`) : <p key={`${template.id}-${placement.blockId}`} className="text-muted">Baustein nicht verfügbar.</p>;
                })}
              </div>
            </details>)}
          </div>
        )}
      </section>

      <section>
        <h2>Steckbrief-Bausteine</h2>
        <p className="text-muted">Die folgenden normalen Bibliotheksbausteine können als Grundlage eigener Steckbriefvorlagen angelegt werden.</p>
        <button type="button" onClick={() => void importProfileBlocks()} disabled={busy}>Steckbrief-Bausteine anlegen</button>
      </section>

      <section>
        <h2>Praxisübergreifendes Standardpaket</h2>
        <p className="text-muted">
          Das Paket enthält „Befundbesprechung und weiteres Vorgehen“ und „Persönlicher Versorgungsplan“. Gemeinsame Bausteine werden nur einmal angelegt. Die Übernahme erfolgt ausdrücklich und ändert keine bereits vorhandenen Inhalte.
        </p>
        {standardPackageInstalled
          ? <>
            <p role="status" className="text-muted">Das Standardpaket ist bereits vorhanden. Eine normale erneute Übernahme ändert keine vorhandenen Inhalte.</p>
            <button type="button" onClick={() => void replaceFindingReviewStandard()} disabled={busy}>Standardpaket ausdrücklich ersetzen</button>
          </>
          : <button type="button" onClick={() => void importFindingReviewStandard()} disabled={busy}>Standardpaket übernehmen</button>}
        {notice && <p role="status" className="text-muted">{notice}</p>}
      </section>

      <section>
        <h2>Weitere zentrale Standardvorlage</h2>
        <p className="text-muted">
          „Funktionelle Einschränkungen und Unterstützungsbedarf“ wird unabhängig vom bestehenden Standardpaket übernommen.
        </p>
        {functionalSupportStandardInstalled
          ? <>
            <p role="status" className="text-muted">Die Standardvorlage ist bereits vorhanden. Eine erneute Übernahme ändert keine vorhandenen Inhalte.</p>
            <button type="button" onClick={() => void updateFunctionalSupportStandard()} disabled={busy}>Paketaktualisierung prüfen</button>
          </>
          : <button type="button" onClick={() => void importFunctionalSupportStandard()} disabled={busy}>Standardvorlage übernehmen</button>}
        {functionalSupportNotice && <p role="status" className="text-muted">{functionalSupportNotice}</p>}
      </section>

      <section>
        <h2>Geriatrischer Kurzcheck und Versorgungsplanung</h2>
        <button type="button" onClick={() => void manageGeriatricCheck(geriatricCheckInstalled)} disabled={busy}>
          {geriatricCheckInstalled ? "Geriatriepaket ausdrücklich ersetzen" : "Geriatriepaket übernehmen"}
        </button>
        {geriatricCheckNotice && <p role="status" className="text-muted">{geriatricCheckNotice}</p>}
      </section>

      <section>
        <h2>Weitere Bausteine</h2>
        {additionalBlocks.length === 0 ? <p className="text-muted">Alle aktiven Bausteine werden in Vorlagen verwendet.</p> : (
          <div style={{ display: "grid", gap: "0.5rem" }}>
            {additionalBlocks.map((block) => renderBlock(block, `additional-${block.id}`))}
          </div>
        )}
      </section>

      <form ref={editorFormRef} onSubmit={(event) => void save(event)} style={{ display: "grid", gap: "0.75rem" }}>
        <h2>{editingId ? "Baustein bearbeiten" : "Baustein anlegen"}</h2>
        {editingBlock && (editingBlock.usedInTemplates ?? []).length > 0 && <p role="note" className="text-muted">Dieser Baustein wird in {(editingBlock.usedInTemplates ?? []).length} Vorlage{(editingBlock.usedInTemplates ?? []).length === 1 ? "" : "n"} verwendet. Änderungen betreffen: {(editingBlock.usedInTemplates ?? []).map((template) => template.name).join(", ")}.</p>}
        <label>Bausteinart<select value={draft.blockType} onChange={(event) => changeType(event.target.value as PracticeDocumentationBlockType)} disabled={busy || Boolean(editingId)}>
          {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <p className="text-muted text-small" data-documentation-block-type-help style={{ margin: 0 }}>
          {TYPE_HELP[draft.blockType]}
        </p>
        <label>Titel<input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} maxLength={120} required disabled={busy} /></label>
        <fieldset>
          <legend>Verfügbar für</legend>
          <label><input type="checkbox" checked={draft.allowedTemplateCategories.includes("documentation")} onChange={() => toggleCategory("documentation")} disabled={busy} />Dokumentationen</label>
          <label><input type="checkbox" checked={draft.allowedTemplateCategories.includes("profile")} onChange={() => toggleCategory("profile")} disabled={busy} />Steckbriefe</label>
        </fieldset>
        {(draft.blockType === "text" || draft.blockType === "paragraph" || draft.blockType === "hint") && (
          <label>{draft.blockType === "paragraph" ? "Inhalt" : "Eingabeaufforderung"}<textarea value={draft.text} onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value }))} rows={draft.blockType === "paragraph" ? 10 : 4} required disabled={busy} /></label>
        )}
        {(draft.blockType === "text" || draft.blockType === "hint") && (
          <label>Eingabehinweis (optional, wird nicht exportiert)<textarea
            value={draft.helperText}
            onChange={(event) => setDraft((current) => ({ ...current, helperText: event.target.value }))}
            rows={2}
            disabled={busy}
          /></label>
        )}
        {draft.blockType === "measurement" && (
          <label>Einheit<input value={draft.unit} onChange={(event) => setDraft((current) => ({ ...current, unit: event.target.value }))} maxLength={40} disabled={busy} /></label>
        )}
        {(draft.blockType === "text" || draft.blockType === "measurement" || draft.blockType === "month") && (
          <fieldset style={{ display: "grid", gap: "0.75rem" }}>
            <legend>Zusammengesetzter Ausgabetext (optional)</legend>
            {draft.documentationSegments.map((segment, segmentIndex) => (
              <div key={segmentIndex} style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginBottom: "0.4rem" }}>
                <select
                  value={segment.kind}
                  onChange={(event) => updateDocumentationSegment(segmentIndex,
                    event.target.value === "text"
                      ? { kind: "text", text: "" }
                      : event.target.value === "answerRef"
                        ? { kind: "answerRef", fieldId: "__primary" }
                        : { kind: "conditional", fieldId: "__primary", optionValue: "", segments: [{ kind: "text", text: "" }] },
                  )}
                  disabled={busy}
                >
                  <option value="text">Fester Text</option>
                  <option value="answerRef">Referenzwert</option>
                  <option value="conditional">Bedingte Variante</option>
                </select>
                {segment.kind === "text" && (
                  <input value={segment.text} onChange={(event) => updateDocumentationSegment(segmentIndex, { text: event.target.value })} disabled={busy} />
                )}
                {segment.kind === "answerRef" && (
                  <select value={segment.fieldId} onChange={(event) => updateDocumentationSegment(segmentIndex, { fieldId: event.target.value })} disabled={busy}>
                    <option value="__primary">Primärer Feldwert</option>
                    {draft.additionalFields.map((field) => <option key={field.id} value={field.id}>{field.label || "Unbenannte Zusatzangabe"}</option>)}
                  </select>
                )}
                {segment.kind === "conditional" && (
                  <>
                    <select value={segment.fieldId} onChange={(event) => updateDocumentationSegment(segmentIndex, { fieldId: event.target.value })} disabled={busy}>
                      {draft.blockType === "selection" || draft.blockType === "list" ? <option value="__primary">Primäre Frage</option> : null}
                      {draft.additionalFields.map((field) => <option key={field.id} value={field.id}>{field.label || "Unbenannte Zusatzangabe"}</option>)}
                    </select>
                    <input value={segment.optionValue} placeholder="Bedingungswert" onChange={(event) => updateDocumentationSegment(segmentIndex, { optionValue: event.target.value })} disabled={busy} />
                    {segment.segments.map((nested, nestedIndex) => (
                      <span key={nestedIndex} style={{ display: "inline-flex", gap: "0.25rem" }}>
                        <select value={nested.kind} onChange={(event) => updateDocumentationConditionalSegment(segmentIndex, nestedIndex, event.target.value === "text" ? { kind: "text", text: "" } : { kind: "answerRef", fieldId: "__primary" })} disabled={busy}>
                          <option value="text">Fester Text</option>
                          <option value="answerRef">Referenzwert</option>
                        </select>
                        {nested.kind === "text" ? (
                          <input value={nested.text} onChange={(event) => updateDocumentationConditionalSegment(segmentIndex, nestedIndex, { text: event.target.value })} disabled={busy} />
                        ) : <span>Monatswert</span>}
                      </span>
                    ))}
                    <button type="button" onClick={() => setDraft((current) => ({ ...current, documentationSegments: current.documentationSegments.map((entry, index) => index === segmentIndex && entry.kind === "conditional" ? { ...entry, segments: [...entry.segments, { kind: "text", text: "" }] } : entry) }))} disabled={busy}>
                      Variantensegment hinzufügen
                    </button>
                  </>
                )}
                <button type="button" onClick={() => setDraft((current) => ({ ...current, documentationSegments: current.documentationSegments.filter((_, index) => index !== segmentIndex) }))} disabled={busy}>
                  Entfernen
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setDraft((current) => ({ ...current, documentationSegments: [...current.documentationSegments, { kind: "text", text: "" }] }))} disabled={busy}>Segment hinzufügen</button>
          </fieldset>
        )}
        {(draft.blockType === "selection" || draft.blockType === "list") && (
          <fieldset style={{ display: "grid", gap: "0.75rem" }}>
            <legend>Optionen</legend>
            {draft.blockType === "list" && <label>Darstellung der Optionen<select value={draft.documentationItemType} onChange={(event) => setDraft((current) => ({ ...current, documentationItemType: event.target.value as Draft["documentationItemType"] }))} disabled={busy}><option value="listItem">Liste</option><option value="bodyText">Absatz</option></select></label>}
            <label>Gemeinsamer Eingangssatz<textarea value={draft.sharedDocumentationText} onChange={(event) => setDraft((current) => ({ ...current, sharedDocumentationText: event.target.value }))} rows={3} disabled={busy} /></label>
            {draft.options.map((option, index) => <div key={option.value ?? `new-${index}`} style={{ display: "grid", gap: "0.4rem", borderBottom: "1px solid #ddd", paddingBottom: "0.75rem" }}>
              <label>Option {index + 1}<input value={option.label} onChange={(event) => updateOption(index, { label: event.target.value })} required disabled={busy} /></label>
              <label>Ausgabetext<textarea value={option.documentationText} onChange={(event) => updateOption(index, { documentationText: event.target.value })} rows={3} required={(option.documentationSegments?.length ?? 0) === 0} disabled={busy} /></label>
              <fieldset>
                <legend>Zusammengesetzter Ausgabetext (optional)</legend>
                {(option.documentationSegments ?? []).map((segment, segmentIndex) => <div key={`${index}-${segmentIndex}`} style={{ display: "flex", gap: "0.4rem", marginBottom: "0.4rem" }}>
                  <select value={segment.kind} onChange={(event) => updateOptionSegment(index, segmentIndex, event.target.value === "text" ? { kind: "text", text: "" } : { kind: "answerRef", fieldId: draft.additionalFields[0]?.id ?? "" })} disabled={busy}>
                    <option value="text">Fester Text</option>
                    <option value="answerRef">Zusatzangabe</option>
                    <option value="conditional">Bedingte Variante</option>
                  </select>
                  {segment.kind === "text" ? <input value={segment.text} onChange={(event) => updateOptionSegment(index, segmentIndex, { text: event.target.value })} disabled={busy} /> : segment.kind === "answerRef" ? <select value={segment.fieldId} onChange={(event) => updateOptionSegment(index, segmentIndex, { fieldId: event.target.value })} disabled={busy}><option value="">Zusatzangabe wählen</option>{draft.additionalFields.map((field) => <option key={field.id} value={field.id}>{field.label || "Unbenannte Zusatzangabe"}</option>)}</select> : segment.kind === "conditional" ? <>
                    <select value={segment.fieldId} onChange={(event) => updateOptionSegment(index, segmentIndex, { fieldId: event.target.value })} disabled={busy}>
                      <option value="__primary">Primäre Auswahl</option>
                      {draft.additionalFields.map((field) => <option key={field.id} value={field.id}>{field.label || "Unbenannte Zusatzangabe"}</option>)}
                    </select>
                    <select value={segment.optionValue} onChange={(event) => updateOptionSegment(index, segmentIndex, { optionValue: event.target.value })} disabled={busy}>
                      {(segment.fieldId === "__primary" ? draft.options : draft.additionalFields.find((field) => field.id === segment.fieldId)?.options ?? []).map((choice) => <option key={typeof choice === "string" ? choice : choice.value} value={typeof choice === "string" ? choice : choice.value}>{typeof choice === "string" ? choice : choice.label}</option>)}
                    </select>
                    <span>Variante:</span>
                    {segment.segments.map((nested, nestedIndex) => <span key={nestedIndex} style={{ display: "inline-flex", gap: "0.25rem" }}><select value={nested.kind} onChange={(event) => updateConditionalSegment(index, segmentIndex, nestedIndex, event.target.value === "text" ? { kind: "text", text: "" } : { kind: "answerRef", fieldId: draft.additionalFields[0]?.id ?? "" })} disabled={busy}><option value="text">Fester Text</option><option value="answerRef">Zusatzangabe</option></select>{nested.kind === "text" ? <input value={nested.text} onChange={(event) => updateConditionalSegment(index, segmentIndex, nestedIndex, { text: event.target.value })} disabled={busy} /> : <select value={nested.fieldId} onChange={(event) => updateConditionalSegment(index, segmentIndex, nestedIndex, { fieldId: event.target.value })} disabled={busy}><option value="">Zusatzangabe wählen</option>{draft.additionalFields.map((field) => <option key={field.id} value={field.id}>{field.label || "Unbenannte Zusatzangabe"}</option>)}</select>}<button type="button" onClick={() => setDraft((current) => ({ ...current, options: current.options.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, documentationSegments: (candidate.documentationSegments ?? []).map((entry, entryIndex) => entryIndex === segmentIndex && entry.kind === "conditional" ? { ...entry, segments: entry.segments.filter((_, currentNestedIndex) => currentNestedIndex !== nestedIndex) } : entry) } : candidate) }))} disabled={busy}>Entfernen</button></span>)}
                    <button type="button" onClick={() => setDraft((current) => ({ ...current, options: current.options.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, documentationSegments: (candidate.documentationSegments ?? []).map((entry, entryIndex) => entryIndex === segmentIndex && entry.kind === "conditional" ? { ...entry, segments: [...entry.segments, { kind: "text", text: "" }] } : entry) } : candidate) }))} disabled={busy}>Variantensegment hinzufügen</button>
                  </> : <span>Aufzählung im Fließtext ist nur in Ausgabevarianten verfügbar.</span>}
                  <button type="button" onClick={() => setDraft((current) => ({ ...current, options: current.options.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, documentationSegments: (candidate.documentationSegments ?? []).filter((_, currentIndex) => currentIndex !== segmentIndex) } : candidate) }))} disabled={busy}>Entfernen</button>
                </div>)}
                <button type="button" onClick={() => updateOption(index, { documentationSegments: [...(option.documentationSegments ?? []), { kind: "text", text: "" }] })} disabled={busy}>Segment hinzufügen</button>
                <button type="button" onClick={() => updateOption(index, { documentationSegments: [...(option.documentationSegments ?? []), { kind: "conditional", fieldId: "__primary", optionValue: draft.options[0]?.value ?? draft.options[0]?.label ?? "", segments: [{ kind: "text", text: "" }] }] })} disabled={busy}>Bedingte Variante hinzufügen</button>
              </fieldset>
              {draft.options.length > 1 && <button type="button" onClick={() => removeOption("__primary", option.value ?? option.label)} disabled={busy}>Option entfernen</button>}
            </div>)}
            <button type="button" onClick={() => setDraft((current) => ({ ...current, options: [...current.options, { label: "", documentationText: "" }] }))} disabled={busy}>Option hinzufügen</button>
          </fieldset>
        )}
        {(draft.blockType === "selection" || draft.blockType === "list" || draft.blockType === "repeatable" || draft.blockType === "text" || draft.blockType === "measurement" || draft.blockType === "month") && <fieldset style={{ display: "grid", gap: "0.75rem" }}>
          <legend>Optionale Zusatzangaben</legend>
          {draft.additionalFields.map((field, index) => <div key={field.id} style={{ display: "grid", gap: "0.4rem", borderBottom: "1px solid #ddd", paddingBottom: "0.75rem" }}>
            <label>Feldbezeichnung<input value={field.label} onChange={(event) => updateField(index, { label: event.target.value })} required disabled={busy} /></label>
            {draft.blockType === "repeatable" && <label>Aufklappbarer Bereich (optional; gleicher Name fasst Felder zusammen)<input
              value={field.disclosureLabel ?? ""}
              onChange={(event) => updateField(index, { disclosureLabel: event.target.value })}
              maxLength={120}
              disabled={busy}
            /></label>}
            {draft.blockType === "repeatable" && <label>Instanz-Ausgabetext (optional)<textarea value={field.documentationText ?? ""} onChange={(event) => updateField(index, { documentationText: event.target.value })} rows={2} disabled={busy} /></label>}
            <label>Feldtyp<select value={field.type} onChange={(event) => {
              const type = event.target.value as PracticeDocumentationAdditionalFieldInput["type"];
              updateField(index, {
                type,
                options: type === "select" || type === "multi_select" ? (field.options ?? [newFieldOption()]) : undefined,
                ...((type === "text" || type === "textarea") ? {} : { helperText: undefined }),
              });
            }} disabled={busy}><option value="text">Kurzer Text</option><option value="textarea">Längerer Text</option><option value="date">Datum</option><option value="time">Uhrzeit</option><option value="month">Monat/Jahr</option><option value="number">Zahl</option><option value="select">Auswahl</option><option value="multi_select">Mehrfachauswahl</option><option value="yes_no">Ja/Nein</option><option value="checkbox">Kontrollfeld</option></select></label>
            {(field.type === "text" || field.type === "textarea") && <label>Eingabehinweis (optional, wird nicht exportiert)<textarea
              value={field.helperText ?? ""}
              onChange={(event) => updateField(index, { helperText: event.target.value })}
              rows={2}
              disabled={busy}
            /></label>}
            {(field.type === "select" || field.type === "multi_select") && <fieldset><legend>Auswahloptionen</legend>{(field.options ?? []).map((choice, choiceIndex) => <div key={choice.value} style={{ display: "flex", gap: "0.4rem" }}><input value={choice.label} placeholder="Bezeichnung" onChange={(event) => updateField(index, { options: (field.options ?? []).map((candidate, currentIndex) => currentIndex === choiceIndex ? { ...candidate, label: event.target.value } : candidate) })} disabled={busy} /><input value={choice.value} placeholder="Wert" onChange={(event) => updateField(index, { options: (field.options ?? []).map((candidate, currentIndex) => currentIndex === choiceIndex ? { ...candidate, value: event.target.value } : candidate) })} disabled={busy} />{(field.options ?? []).length > 1 && <button type="button" onClick={() => removeOption(field.id ?? "", choice.value)} disabled={busy}>Option entfernen</button>}</div>)}<button type="button" onClick={() => updateField(index, { options: [...(field.options ?? []), newFieldOption()] })} disabled={busy}>Auswahloption hinzufügen</button></fieldset>}
            <fieldset><legend>Anzeigen wenn</legend><select value={field.showForFieldId ?? "__primary"} onChange={(event) => updateField(index, { showForFieldId: event.target.value === "__primary" ? undefined : event.target.value, showForOptionValues: [] })} disabled={busy}><option value="__primary">Primäre Auswahl</option>{draft.additionalFields.slice(0, index).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label || "Unbenannte Zusatzangabe"}</option>)}</select>{(field.showForFieldId ? (() => { const source = draft.additionalFields.find((candidate) => candidate.id === field.showForFieldId); return source?.type === "yes_no" ? [{ value: "ja", label: "Ja" }, { value: "nein", label: "Nein" }] : source?.options ?? []; })() : (draft.blockType === "selection" || draft.blockType === "list" ? draft.options : [])).map((option) => { const value = typeof option === "string" ? option : (option.value ?? option.label); const label = typeof option === "string" ? option : option.label; const selectedValues = field.showForOptionValues ?? []; return <label key={value} style={{ display: "block" }}><input type="checkbox" checked={selectedValues.includes(value)} onChange={(event) => updateField(index, { showForOptionValues: event.target.checked ? [...selectedValues, value] : selectedValues.filter((candidate) => candidate !== value) })} disabled={busy} /> {label || "Unbenannte Option"}</label>; })}</fieldset>
            <label style={{ display: "flex", gap: "0.5rem" }}><input type="checkbox" checked={field.required === true} onChange={(event) => updateField(index, { required: event.target.checked })} disabled={busy} />Pflichtangabe, wenn sichtbar</label>
            <button type="button" onClick={() => field.id
              ? removeAdditionalField(field.id)
              : setError("Die Zusatzangabe besitzt keine stabile Feld-ID und kann nicht sicher entfernt werden.")} disabled={busy}>Zusatzangabe entfernen</button>
          </div>)}
          <button type="button" onClick={() => setDraft((current) => ({ ...current, additionalFields: [...current.additionalFields, newAdditionalField()] }))} disabled={busy}>Zusatzangabe hinzufügen</button>
        </fieldset>}
        <details>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Ausgabevarianten (optional)</summary>
          <p className="text-muted text-small">Nicht konfigurierte Texte werden in der jeweiligen Ausgabe später ausgelassen. Die bisherige Standardausgabe bleibt unverändert.</p>
          <div style={{ display: "grid", gap: "0.75rem" }}>
            {PRACTICE_DOCUMENTATION_OUTPUT_VARIANTS.map(({ id, label }) => {
              const variant = draft.outputVariants[id];
              return <section key={id} data-output-variant={id} style={{ borderTop: "1px solid #ddd", paddingTop: "0.65rem" }}>
                <label style={{ display: "flex", gap: "0.5rem", fontWeight: 600 }}>
                  <input type="checkbox" checked={Boolean(variant)} onChange={(event) => setVariantEnabled(id, event.target.checked)} disabled={busy} />
                  {label}
                </label>
                {variant && <div style={{ display: "grid", gap: "0.6rem", marginTop: "0.5rem" }}>
                  <label>Ausgabeformat<select
                    aria-label={`Ausgabeformat ${label}`}
                    value={variant.outputFormat ?? "lines"}
                    onChange={(event) => updateVariant(id, { outputFormat: event.target.value as "lines" | "prose" })}
                    disabled={busy}
                  >
                    <option value="lines">Einzelne Zeilen</option>
                    <option value="prose">Zusammenhängender Fließtext</option>
                  </select></label>
                  <label>Einleitungstext (optional)<textarea
                    value={variant.introductionText ?? ""}
                    onChange={(event) => updateVariant(id, { introductionText: event.target.value })}
                    rows={2}
                    maxLength={1000}
                    disabled={busy}
                  /></label>
                  <DocumentationVariantOutputEditor
                    label="Ausgabetext des Bausteins"
                    allowConditionalFieldList={draft.blockType !== "repeatable"}
                    value={{ outputMode: variant.outputMode, documentationText: variant.documentationText, documentationSegments: variant.documentationSegments }}
                    sources={variantSegmentSources}
                    optionTexts={variant.optionTexts}
                    disabled={busy}
                    onChange={(output) => updateVariant(id, output)}
                  />
                  {draft.blockType === "list" && <label>Gemeinsamer Ausgabetext<textarea
                    value={variant.sharedDocumentationText ?? ""}
                    onChange={(event) => updateVariant(id, { sharedDocumentationText: event.target.value })}
                    rows={2}
                    disabled={busy}
                  /></label>}
                  {(draft.blockType === "selection" || draft.blockType === "list") && draft.options.map((option, index) => {
                    const optionValue = option.value ?? option.label;
                    return <DocumentationVariantOutputEditor
                      key={option.value ?? `new-${index}`}
                      label={`Ausgabe für Option: ${option.label || `Option ${index + 1}`}`}
                      value={variant.optionTexts?.__primary?.[optionValue] ?? {}}
                      sources={variantSegmentSources}
                      optionTexts={variant.optionTexts}
                      disabled={busy}
                      onChange={(output) => updateVariantField(id, "optionTexts", "__primary", optionValue, output)}
                    />;
                  })}
                  {draft.blockType !== "repeatable" && draft.additionalFields.map((field, index) => {
                    const fieldId = field.id ?? `__new_${index}`;
                    return <div key={fieldId} style={{ display: "grid", gap: "0.5rem" }}>
                      <DocumentationVariantOutputEditor
                        label={`Ausgabe für Zusatzangabe: ${field.label || `Feld ${index + 1}`}`}
                        value={variant.fieldTexts?.[fieldId] ?? {}}
                        sources={variantSegmentSources}
                        optionTexts={variant.optionTexts}
                        disabled={busy}
                        onChange={(output) => updateVariantField(id, "fieldTexts", fieldId, null, output)}
                      />
                      {(field.type === "select" || field.type === "multi_select") && (field.options ?? []).map((option) => <DocumentationVariantOutputEditor
                        key={`${fieldId}-${option.value}`}
                        label={`Ausgabe für ${field.label}: ${option.label}`}
                        value={variant.optionTexts?.[fieldId]?.[option.value] ?? {}}
                        sources={variantSegmentSources}
                        optionTexts={variant.optionTexts}
                        disabled={busy}
                        onChange={(output) => updateVariantField(id, "optionTexts", fieldId, option.value, output)}
                      />)}
                    </div>;
                  })}
                  {draft.blockType === "repeatable" && <fieldset style={{ display: "grid", gap: "0.75rem" }}>
                    <legend>Ausgabe je wiederholbarem Eintrag</legend>
                    <label style={{ display: "flex", gap: "0.5rem" }}>
                      <input
                        type="checkbox"
                        checked={variant.repeatableGroups?.__primary?.inheritInstanceTexts === true}
                        onChange={(event) => updateRepeatableVariantDefaults(id, event.target.checked)}
                        disabled={busy}
                      />
                      Nicht individuell konfigurierte Felder: Standard übernehmen
                    </label>
                    <label>Dokumenttyp<select
                      aria-label="Dokumenttyp der Wiederholungsgruppe"
                      value={variant.repeatableGroups?.__primary?.itemType ?? ""}
                      onChange={(event) => updateRepeatableVariantItemType(
                        id,
                        event.target.value
                          ? event.target.value as NonNullable<PracticeDocumentationOutputVariantInput["repeatableGroups"]>[string]["itemType"]
                          : undefined,
                      )}
                      disabled={busy}
                    >
                      <option value="">Bausteinstandard</option>
                      <option value="bodyText">Fließtext</option>
                      <option value="freeText">Hinweistext</option>
                      <option value="measurement">Messwert</option>
                      <option value="status">Status</option>
                      <option value="listItem">Listeneintrag</option>
                    </select></label>
                    <fieldset>
                      <legend>Gruppieren nach Auswahlfeldern</legend>
                      {draft.additionalFields.map((field, index) => {
                        const fieldId = field.id ?? `__new_${index}`;
                        const position = variant.repeatableGroups?.__primary?.groupByFieldKeys?.indexOf(fieldId) ?? -1;
                        if (position < 0 && field.type !== "select" && field.type !== "multi_select") return null;
                        return <label key={fieldId} style={{ display: "block" }}>
                          <input type="checkbox" checked={position >= 0} disabled={busy}
                            onChange={(event) => toggleRepeatableGroupingField(id, fieldId, event.target.checked)} />
                          {position >= 0 ? `${position + 1}. ` : ""}{field.label || `Feld ${index + 1}`}
                        </label>;
                      })}
                    </fieldset>
                    {draft.additionalFields.map((field, index) => {
                      const fieldId = field.id ?? `__new_${index}`;
                      const fieldOptions = additionalFieldOutputOptions(field);
                      const repeatableGroup = variant.repeatableGroups?.__primary;
                      return <div key={fieldId} style={{ display: "grid", gap: "0.5rem", borderBottom: "1px solid #ddd", paddingBottom: "0.75rem" }}>
                        <DocumentationVariantOutputEditor
                          label={`Ausgabe für Detailfeld: ${field.label || `Feld ${index + 1}`}`}
                          allowConditionalFieldList
                          value={repeatableGroup?.fieldTexts?.[fieldId] ?? {}}
                          sources={repeatableVariantSegmentSources}
                          optionTexts={repeatableGroup?.optionTexts}
                          disabled={busy}
                          useInstanceDefault={repeatableGroup?.inheritInstanceTexts === true}
                          onChange={(output) => updateRepeatableVariantField(id, "fieldTexts", fieldId, null, output)}
                        />
                        {fieldOptions.map((option) => <DocumentationVariantOutputEditor
                          key={`${fieldId}-${option.value}`}
                          label={`Ausgabe für ${field.label || `Feld ${index + 1}`}: ${option.label}`}
                          value={repeatableGroup?.optionTexts?.[fieldId]?.[option.value] ?? {}}
                          sources={repeatableVariantSegmentSources}
                          optionTexts={repeatableGroup?.optionTexts}
                          disabled={busy}
                          useInstanceDefault={repeatableGroup?.inheritInstanceTexts === true}
                          onChange={(output) => updateRepeatableVariantField(id, "optionTexts", fieldId, option.value, output)}
                        />)}
                      </div>;
                    })}
                  </fieldset>}
                </div>}
              </section>;
            })}
          </div>
        </details>
        {draft.blockType !== "hint" && <label style={{ display: "flex", gap: "0.5rem" }}><input type="checkbox" checked={draft.required} onChange={(event) => setDraft((current) => ({ ...current, required: event.target.checked }))} disabled={busy} />Pflichtfeld</label>}
        {error && <p role="alert" className="text-error">{error}</p>}
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button type="submit" disabled={busy || !draft.title.trim()}>Speichern</button>
          {editingId && <button type="button" onClick={reset} disabled={busy}>Abbrechen</button>}
        </div>
      </form>
    </>
  );
}
