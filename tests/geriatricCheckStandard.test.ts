jest.mock("@/lib/prisma", () => ({ prisma: { $transaction: jest.fn() } }));
jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));

import { buildPracticeDocumentationBlockDefinition, getPracticeDocumentationConfiguredOutputVariantIds, resolvePracticeDocumentationBlocks, validatePracticeDocumentationBlock } from "@/lib/practice/documentationBlocks";
import { FINDING_REVIEW_STANDARD_BLOCKS, FINDING_REVIEW_STANDARD_TEMPLATES, getFindingReviewStandardBlockId, getFindingReviewStandardTemplatePlacements } from "@/lib/practice/findingReviewStandard";
import { buildFunctionalSupportStandardDefinitions, getFunctionalSupportStandardBlockId, getFunctionalSupportStandardPlacements } from "@/lib/practice/functionalSupportStandard";
import { buildGeriatricCheckDefinitions, GERIATRIC_CHECK_NAME, GERIATRIC_CHECK_VARIANTS, geriatricCheckPlacements, geriatricCheckTemplateId } from "@/lib/practice/geriatricCheckStandard";
import { manageGeriatricCheckStandard } from "@/lib/practice/installGeriatricCheckStandard";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";
import { PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { GET, POST, PUT } from "@/app/api/practice/documentation-library/geriatric-check/route";
import { computeVisibleQuestionIds } from "@/lib/questionnaire/conditionalLogic";
import { buildOptionsByQuestionId } from "@/lib/questionnaire/multiSelect";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import { buildInternalDocumentationSnapshot } from "@/lib/questionnaire/frozenBlocks";
import { buildQuestionnaireInboxDetail } from "@/lib/questionnaire/inboxDetail";
import { resolveInternalDocumentTitle } from "@/lib/questionnaire/internalDocumentTitle";
import { buildStructuredAppXml } from "@/lib/questionnaire/appTextXml";
import { validateFrozenAnswers } from "@/lib/questionnaire/validateFrozenAnswers";
import { getQuestionOptionValue } from "@/lib/questionnaire/questionOptions";
import type { RepeatableGroupFieldDef } from "@/lib/questionnaire/blockCatalog";
import type { FrozenBlock } from "@/lib/questionnaire/frozenBlocks";

const practiceId = "geriatric-test";
const routine = { gc_home: "alone", gc_independence: "independent", gc_check: "stable", gc_coverage: "independent", gc_course: "stable", gc_need: "none", gc_control: "12" };
const cases: Record<string, Record<string, string>> = {
  "Selbstständige Routinekontrolle": routine,
  "Stabil trotz Pflegegrad, Rollator und Pflegedienst": {
    gc_home: "alone", gc_grade: "2", gc_support: "present", gc_support_people: "family,nursing", gc_check: "stable",
    gc_mobility: "stable", gc_aid_status: "present", gc_aids: "rollator", gc_falls: "one", gc_injury: "none", gc_fall_risk: "high",
    gc_coverage: "supported", gc_course: "stable", gc_compensation: "adequate", gc_need: "none", gc_continuation: "unchanged",
    gc_prescriptions: "nursing", gc_control: "6",
  },
  "Zunehmende Einschränkungen und Anpassungsbedarf": {
    gc_home: "alone", gc_grade: "2", gc_support: "insufficient", gc_support_people: "nursing", gc_check: "worse", gc_falls: "several",
    gc_fall_risk: "high", gc_details: "open", gc_gait: "worse", gc_coverage: "details", gc_meds: "gap", gc_course: "observe", gc_need: "both",
    gc_measures_entries: JSON.stringify([{ gc_measure_type: "home", gc_measure_status: "agreed", gc_task_home: "practice", gc_measure_home: "nursing", gc_measure_time: "time_1" }, { gc_measure_type: "geriatrics", gc_measure_status: "recommended" }]),
    gc_control: "1",
  },
  "Gebesserte Mobilität mit verbleibendem Unterstützungsbedarf": {
    gc_home: "partner", gc_mobility: "improved", gc_aid_status: "present", gc_aids: "stick", gc_course: "improved",
    gc_compensation: "partial", gc_need: "adjust", gc_prescriptions: "patient,family,nursing", gc_control: "3",
  },
  "Neue Auffälligkeiten mit unauffälligen Bereichen": {
    gc_home: "partner", gc_check: "worse", gc_mobility: "normal", gc_details: "open", gc_gait: "normal",
    gc_dizziness: "normal", gc_cognition: "worse", gc_cognition_detail: "memory", gc_mood: "normal",
    gc_food: "worse", gc_food_detail: "drink", gc_swallow: "stable", gc_hearing: "improved", gc_vision: "normal",
    gc_need: "check", gc_control: "3",
  },
  "Gemischte Versorgung und durchgeführter Test": {
    gc_home: "family", gc_support: "insufficient", gc_support_people: "family", gc_coverage: "details", gc_meds: "supported",
    gc_hygiene: "independent", gc_food_care: "gap", gc_nursing_care: "unknown", gc_coverage_note: "Beim Trinken fehlt zeitweise Unterstützung",
    gc_details: "open", gc_food: "worse", gc_food_detail: "drink", gc_course: "observe", gc_need: "adjust",
    gc_tests_entries: JSON.stringify([{ gc_test_name: "test_0", gc_test_result: "14 Sekunden" }]), gc_control: "other", gc_control_other: "Dienstag, 19. Januar",
  },
  "Komplexer Musterfall": {
    gc_home: "other", gc_home_other: "einer Wohngemeinschaft", gc_independence: "partial", gc_grade: "2", gc_grade_process: "upgrade",
    gc_support: "insufficient", gc_support_people: "family,nursing,other", gc_support_other: "eine Nachbarin",
    gc_contacts: "present", gc_contact_people: "family,neighbors,activities",
    gc_representation: "proxy,legal", gc_proxy_person: "Anna Muster", gc_legal_person: "Ben Beispiel", gc_gdb: "70", gc_markers: "g,b",
    gc_check: "worse", gc_mobility: "stable", gc_aid_status: "present", gc_aids: "stick,rollator", gc_falls: "several", gc_injury: "injury", gc_fall_risk: "high",
    gc_details: "open", gc_gait: "worse", gc_dizziness: "stable", gc_cognition: "worse", gc_cognition_detail: "memory,orientation",
    gc_mood: "worse", gc_mood_detail: "drive", gc_food: "worse", gc_food_detail: "drink,weight", gc_swallow: "stable",
    gc_continence: "stable", gc_pain: "worse", gc_pain_impact: "present", gc_vision: "stable", gc_hearing: "improved", gc_check_note: "Hörgerät zum Gespräch mitgebracht",
    gc_tests_entries: JSON.stringify([{ gc_test_name: "test_0", gc_test_result: "18 Sekunden", gc_test_date: "2026-12-20" }, { gc_test_name: "test_1", gc_test_result: "5 Wiederholungen in 19 Sekunden" }]),
    gc_coverage: "details", gc_meds: "supported", gc_hygiene: "supported", gc_food_care: "gap", gc_nursing_care: "supported", gc_coverage_note: "Am Nachmittag fehlt Unterstützung beim Trinken",
    gc_communication: "open", gc_language: "present", gc_interpretation: "family", gc_in_person: "support", gc_phone: "support", gc_digital: "unavailable", gc_adherence: "needed", gc_adherence_support: "family,nursing",
    gc_course: "observe", gc_compensation: "partial", gc_need: "both", gc_continuation: "adjusted", gc_prescriptions: "patient,family,nursing",
    gc_measures_entries: JSON.stringify([
      { gc_measure_type: "home", gc_measure_status: "agreed", gc_measure_home: "nursing,household", gc_measure_time: "time_1", gc_task_home: "practice", gc_measure_decision: "agree", gc_measure_agreement: "Die Tochter nimmt am nächsten Gespräch teil" },
      { gc_measure_type: "aids", gc_measure_status: "recommended", gc_measure_aids: "stick,rollator", gc_task_aids: "family" },
    ]),
    gc_control: "other", gc_control_other: "20. Januar 2027",
  },
};

const definitions = buildGeriatricCheckDefinitions(practiceId);
const frozenBlocks = resolvePracticeDocumentationBlocks(definitions, geriatricCheckPlacements(practiceId));

function project(answers: Record<string, string>, outputVariantId: string) {
  return buildPracticeOutputProjection({ frozenBlocks, answers, outputVariantId });
}

function reorderJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reorderJson) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reorderJson(child)])) as T;
}

function assertStableProjection(
  blocks: FrozenBlock[], reloaded: FrozenBlock[], variant: string,
  answers: Record<string, string>, alternate: Record<string, string>,
) {
  const expected = buildPracticeOutputProjection({ frozenBlocks: blocks, outputVariantId: variant, answers });
  expect(expected.outputStatus).toBe("text");
  for (const frozenBlocks of [reloaded, JSON.parse(JSON.stringify(reorderJson(blocks))) as FrozenBlock[]]) {
    expect(buildPracticeOutputProjection({ frozenBlocks, outputVariantId: variant, answers: reorderJson(alternate) })).toEqual(expected);
  }
  return expected.compactText;
}

// Absätze durch Leerzeile getrennt; Listeneinträge (Maßnahmen, Tests) eingerückt direkt unter ihrer Einleitung.
function renderLetter(items: ReadonlyArray<{ type: string; text: string }>): string {
  return items.reduce((output, { type, text }, index) => {
    if (type === "listItem") return `${output}\n    – ${text}`;
    return index === 0 ? text : `${output}\n\n${text}`;
  }, "");
}

it("projects both routine outputs from seven explicit selections", () => {
  expect(Object.keys(routine)).toHaveLength(7);
  expect(project(routine, "patientenbrief").compactText).toContain("Sie leben allein. Sie versorgen sich selbstständig.");
  expect(project(routine, "krankenblatt").compactText).toContain("Persönliche HA-Kontrolle in 12 Mon.");
  expect(project({}, "patientenbrief").compactText).toBe("");
  expect(validateFrozenAnswers({}, frozenBlocks).ok).toBe(true);
  expect(validateFrozenAnswers(routine, frozenBlocks).ok).toBe(true);
});

it("declares complete variant coverage and unique stable question IDs", () => {
  for (const { definition } of definitions) {
    expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual([...GERIATRIC_CHECK_VARIANTS]);
  }
  const ids = definitions.flatMap(({ definition }) => definition.block.questionIds);
  expect(new Set(ids).size).toBe(ids.length);
  expect(buildGeriatricCheckDefinitions(practiceId)).toEqual(definitions);
});

it.each(Object.entries(cases))("generates full patient and chart outputs: %s", (_label, answers) => {
  expect(validateFrozenAnswers(answers, frozenBlocks)).toEqual({ ok: true, invalidQuestionIds: [] });
  const inbox = buildQuestionnaireInboxDetail({
    patient_reference: "12345",
    submitted_at: new Date("2026-12-20T10:00:00Z"),
    selected_block_ids: frozenBlocks.map(({ id }) => id),
    deduplicated_questions: frozenBlocks.flatMap(({ questions }) => questions),
    answers,
    frozen_blocks: buildInternalDocumentationSnapshot(frozenBlocks, {
      ...resolveInternalDocumentTitle("bericht", undefined),
      documentKind: "documentation", outputFormat: "formell", outputVariantIds: [...GERIATRIC_CHECK_VARIANTS],
    }),
    source: "practice_direct", session_kind: "internal_documentation", internal_workflow_id: null,
  });
  const letter = inbox.outputVariants?.find(({ id }) => id === "patientenbrief");
  if (!letter) throw new Error("Missing projected patient letter");
  const body = renderLetter(letter.semanticDocument.sections.flatMap(({ items }) => items).filter(({ type }) => type !== "heading"));
  expect(inbox.medicalRecordSummary?.status).toBe("text");
  expect(buildStructuredAppXml(letter.semanticDocument)).toContain('version="2.0"');
  expect(`${letter.semanticDocument.documentTitle}\n\n${body}`).toMatchSnapshot("Patientenbrief");
  expect(inbox.medicalRecordSummary?.text).toMatchSnapshot("Krankenblatt");
});

it("keeps recovery, support and alternative prescription channels distinct", () => {
  const improved = project(cases["Gebesserte Mobilität mit verbleibendem Unterstützungsbedarf"], "patientenbrief").compactText;
  expect(improved).toContain("Gebessert: Beweglichkeit.");
  expect(improved).toContain("Ihre Versorgung muss angepasst werden.");
  expect(improved).toContain("selbst, über Ihre Angehörigen oder über Ihren Pflegedienst");
  const stable = project(cases["Stabil trotz Pflegegrad, Rollator und Pflegedienst"], "patientenbrief").compactText;
  expect(stable).toContain("Sie erhalten Unterstützung durch Angehörige und einen Pflegedienst.");
  expect(stable).toContain("Ihre Sturzgefahr ist erhöht.");
  expect(stable).toContain("Bekannt und unverändert: Einschränkungen der Beweglichkeit.");
  expect(project(routine, "patientenbrief").compactText).not.toMatch(/gestürzt|Sturzgefahr|Rezeptanfragen|Pflegegrad/);
});

it("does not infer individual findings from the overall finding or unknown fields", () => {
  expect(project({ gc_check: "worse" }, "patientenbrief").compactText)
    .toContain("Es zeigten sich neue oder zunehmende Auffälligkeiten.");
  const text = project({ gc_check: "worse", gc_mobility: "worse", gc_pain: "normal", gc_gait: "unknown" }, "patientenbrief").compactText;
  expect(text).toContain("Neue oder zunehmende Auffälligkeiten: Einschränkungen der Beweglichkeit.");
  expect(text).not.toMatch(/Unbekannt|Keine relevanten Auffälligkeiten:|Schmerzen|Gehen/);
  const mixed = project(cases["Neue Auffälligkeiten mit unauffälligen Bereichen"], "patientenbrief").compactText;
  expect(mixed).toContain("Bekannt und unverändert: Schluckbeschwerden.");
  expect(mixed).toContain("Keine relevanten Auffälligkeiten: Beweglichkeit");
  expect(mixed).toContain("Stimmung/Antrieb");
  expect(mixed).not.toContain("Stimmung und Antrieb und");
  expect(mixed).not.toMatch(/Keine relevanten Auffälligkeiten:[^.]*Schluck/);
});

it("keeps requested support, coverage and dated-test wording in the patient letter only", () => {
  const support = project({ ...routine, gc_support: "present", gc_support_people: "" }, "patientenbrief").compactText;
  expect(support).toContain("Sie erhalten Unterstützung.");
  expect(support).not.toContain("Sie erhalten Unterstützung durch .");
  const independent = project({ ...routine, gc_coverage: "independent" }, "patientenbrief").compactText;
  expect(independent).toContain("Eine pflegerische Versorgung ist nicht erforderlich.");
  const complex = project(cases["Komplexer Musterfall"], "patientenbrief").compactText;
  expect(complex).toContain("Gedächtnisprobleme und Orientierungsprobleme");
  expect(complex).not.toContain("Probleme mit Gedächtnis und Orientierung");
  expect(complex).toMatch(/18 Sekunden \([^)]*\)\./);
  expect(complex).not.toMatch(/18 Sekunden\.\s*\(/);
  expect(project(routine, "krankenblatt").compactText)
    .toContain("Medikation, Hygiene, Ernährung und Trinken eigenständig gesichert; keine pflegerische Versorgung erforderlich.");
});

it.each(GERIATRIC_CHECK_VARIANTS)("keeps dependent geriatric outputs adjacent after JSON and click permutations (%s)", (variant) => {
  const answers = cases["Komplexer Musterfall"];
  const rows = JSON.parse(answers.gc_measures_entries) as Array<Record<string, string>>;
  const text = assertStableProjection(frozenBlocks, resolvePracticeDocumentationBlocks(reorderJson(definitions), geriatricCheckPlacements(practiceId)), variant, answers, {
    ...answers, gc_aids: "rollator,stick", gc_food_detail: "weight,drink", gc_cognition_detail: "orientation,memory",
    gc_representation: "legal,proxy", gc_prescriptions: "nursing,patient,family",
    gc_measures_entries: JSON.stringify(reorderJson([rows[0], { ...rows[1], gc_measure_aids: "rollator,stick" }])),
  });
  if (variant === "patientenbrief") {
    expect(text).toContain("Zur Fortbewegung nutzen Sie einen Gehstock und einen Rollator.");
    expect(text).toContain("Gedächtnisprobleme und Orientierungsprobleme");
    expect(text).toContain("verminderter Antrieb");
    expect(text).toContain("verminderte Trinkmenge und unbeabsichtigter Gewichtsverlust");
    expect(text).not.toContain("(Gedächtnisprobleme");
    expect(text).not.toContain("(verminderter Antrieb");
    expect(text).not.toContain("(verminderte Trinkmenge");
  } else {
    expect(text).toContain("Mobilitätshilfe vorhanden. Art: Gehstock und Rollator.");
    expect(text).toContain("Veränderungen mit Beobachtungsbedarf. Teilweise kompensiert. Abklärungsbedarf; Versorgung anpassen.");
  }
});

it.each(GERIATRIC_CHECK_VARIANTS)("outputs only visible and populated representation names, including on old snapshots (%s)", (variant) => {
  const names = { gc_proxy_person: "Anna Muster", gc_legal_person: "Ben Beispiel" };
  if (variant === "krankenblatt") {
    expect(project({ ...names, gc_representation: "proxy" }, variant).compactText).toMatch(/Bevollmächtigte Person: Anna Muster\.$/);
    expect(project({ ...names, gc_representation: "legal" }, variant).compactText).toMatch(/Name der Betreuungsperson: Ben Beispiel\.$/);
  } else {
    expect(project({ ...names, gc_representation: "proxy,legal" }, variant).compactText).toBe("");
  }
  expect(project({ ...names, gc_representation: "legal" }, variant).compactText).not.toContain("Anna Muster");
  expect(project({ ...names }, variant).compactText).toBe("");
  expect(project({ gc_representation: "proxy,legal" }, variant).compactText).not.toMatch(/Bevollmächtigte Person:|Name der Betreuungsperson:/);
  const oldBlocks = frozenBlocks.map((block) => ({ ...block, questions: block.questions.filter(({ id }) => !(id in names)) }));
  const legacyAnswers = cases["Komplexer Musterfall"];
  const output = assertStableProjection(oldBlocks, oldBlocks, variant, legacyAnswers, { ...legacyAnswers, gc_aids: "rollator,stick" });
  expect(output).not.toMatch(/Anna Muster|Ben Beispiel/);
});

it.each([
  ["finding-review", "patient-concerns", "concern_other"],
  ["personal-care-plan", "plan-agreements", "agreement_other"],
] as const)("keeps the %s projection stable with reordered option maps and clicks", (key, blockKey, field) => {
  const template = FINDING_REVIEW_STANDARD_TEMPLATES.find((item) => item.key === key)!;
  const { input } = FINDING_REVIEW_STANDARD_BLOCKS.find((item) => item.key === blockKey)!;
  const validation = validatePracticeDocumentationBlock(input);
  if (!validation.ok) throw new Error(validation.error);
  const definition = buildPracticeDocumentationBlockDefinition(validation.value);
  definition.block.id = getFindingReviewStandardBlockId(practiceId, blockKey);
  const placements = getFindingReviewStandardTemplatePlacements(practiceId, template);
  const blocks = resolvePracticeDocumentationBlocks([{ definition }], placements);
  const [question] = blocks[0].questions;
  const values = [...question.options!.slice(0, 2).map(getQuestionOptionValue), "sonstiges"];
  for (const variant of ["patientenbrief", "krankenblatt"]) {
    const text = assertStableProjection(blocks, resolvePracticeDocumentationBlocks(reorderJson([{ definition }]), placements), variant,
      { [question.id]: values.join(", "), [field]: "Individuelle Angabe" },
      { [question.id]: [...values].reverse().join(", "), [field]: "Individuelle Angabe" });
    expect(text).toContain("Individuelle Angabe");
  }
});

it("keeps functional assessment outputs stable after JSON and click permutations", () => {
  const rows = buildFunctionalSupportStandardDefinitions(practiceId);
  const placements = getFunctionalSupportStandardPlacements(practiceId);
  const blocks = resolvePracticeDocumentationBlocks(rows, placements);
  const primary = blocks.find(({ id }) => id === getFunctionalSupportStandardBlockId(practiceId, "self-care"))!.questions[0];
  const independent = primary.options!.find((option) => typeof option !== "string" && option.label.startsWith("Nein"))!;
  const answers = { [primary.id]: getQuestionOptionValue(independent), selfcare_continence: "S", continence_types: "Harninkontinenz, Versorgung mit Urinkatheter" };
  const text = assertStableProjection(blocks, resolvePracticeDocumentationBlocks(reorderJson(rows), placements), "patientenbrief", answers,
    { ...answers, continence_types: "Versorgung mit Urinkatheter, Harninkontinenz" });
  expect(text).toContain("Versorgung mit Urinkatheter");
});

it("requires a name and a result only when documenting a performed test", () => {
  const invalid = { ...routine, gc_tests_entries: JSON.stringify([{ gc_test_name: "other", gc_test_result: "14 Sekunden" }]) };
  expect(validateFrozenAnswers(invalid, frozenBlocks).invalidQuestionIds).toEqual(["gc_tests_entries"]);
  const valid = { ...routine, gc_tests_entries: JSON.stringify([{ gc_test_name: "other", gc_test_other: "Individueller Test", gc_test_result: "14 Sekunden" }]) };
  expect(validateFrozenAnswers(valid, frozenBlocks).ok).toBe(true);
  const text = project(valid, "patientenbrief").compactText;
  expect(text).toContain("Durchgeführte Tests:\nIndividueller Test: 14 Sekunden.");
  expect(text).not.toContain("auffälliges Testergebnis");
});

it("keeps independent questions visible and suppresses stale answers on every level", () => {
  const answers = {
    ...routine, gc_aid_status: "none", gc_aids: "other", gc_aid_other: "ALTE GEHHILFE", gc_falls: "none", gc_injury: "injury", gc_fall_risk: "high",
    gc_cognition: "worse", gc_cognition_detail: "memory", gc_meds: "gap", gc_coverage_note: "ALTER VERSORGUNGSTEXT",
    gc_measures_entries: JSON.stringify([{ gc_measure_type: "function", gc_task_home: "practice", gc_measure_aids: "rollator", gc_measure_aids_other: "ALTES HILFSMITTEL" }]),
  };
  const questions = frozenBlocks.flatMap(({ questions }) => questions);
  const visible = computeVisibleQuestionIds(frozenBlocks.flatMap(({ conditionalRules }) => conditionalRules), questions.map(({ id }) => id), answers, undefined, buildOptionsByQuestionId(questions));
  expect([...visible]).toEqual(expect.arrayContaining(["gc_mobility", "gc_aid_status", "gc_falls", "gc_fall_risk"]));
  for (const hidden of ["gc_aids", "gc_aid_other", "gc_injury", "gc_cognition", "gc_cognition_detail", "gc_meds", "gc_coverage_note"]) expect(visible.has(hidden)).toBe(false);
  for (const output of GERIATRIC_CHECK_VARIANTS) {
    const text = project(answers, output).compactText;
    expect(text).toContain("Sturzgefahr");
    expect(text).not.toMatch(/verletzung|rollator|ALT[ E]|Gedächtnis|Häusliche Hilfe abstimmen|vereinbart/i);
  }
});

// Sichtbarkeitsregeln liefern die Vorgängerantworten, damit auch Folgefragen erreichbar getestet werden.
function gateAnswers(block: FrozenBlock, questionId: string): Record<string, string> {
  const rule = block.conditionalRules.find((candidate) => candidate.targetId === questionId);
  if (!rule) return {};
  const conditions = "mode" in rule.condition ? rule.condition.conditions : [rule.condition];
  return Object.fromEntries(conditions.flatMap((condition) =>
    condition.target.kind === "question" ? [[condition.target.questionId, String(condition.value)]] : []));
}

it("produces clean German output for every answer option in both variants", () => {
  const problems: string[] = [];
  const inspect = (context: string, text: string) => {
    if (/\.\.|\s{2,}|\s[,.;:]|undefined|\[object|\bnull\b|\b(?:ihre[nmrs]?|ihr)\b/.test(text)) problems.push(`${context}: ${text}`);
    for (const line of text.split("\n")) if (line.trim() && !/^[A-ZÄÖÜ0-9].*(?:[.:]|\))$/.test(line.trim())) problems.push(`${context}: ${line}`);
  };
  let checked = 0;
  const silent: string[] = [];
  for (const block of frozenBlocks) {
    for (const question of block.questions) {
      const cases: Array<{ label: string; answers: Record<string, string> }> = [];
      if (question.type === "repeatable_group") {
        const fields = question.groupSchema ?? [];
        const base: Record<string, string> = question.id === "gc_tests_entries"
          ? { gc_test_name: "test_0", gc_test_other: "Eigener Test", gc_test_result: "5 Sekunden" }
          : { gc_measure_type: "apply" };
        for (const field of fields) {
          const values = field.type === "select" || field.type === "multi_select"
            ? (field.options ?? []).map(getQuestionOptionValue)
            : [field.type === "date" ? "2026-12-20" : "Beispieltext"];
          for (const value of values) {
            const entry: Record<string, string> = { ...base };
            const place = (target: RepeatableGroupFieldDef) => {
              if (!target.conditionalOn) return;
              const parent = fields.find(({ key }) => key === target.conditionalOn)!;
              place(parent);
              entry[parent.key] = (target.conditionalValues ?? [target.conditionalValue!])[0];
            };
            place(field);
            entry[field.key] = value;
            cases.push({ label: `${field.key}=${value}`, answers: { [question.id]: JSON.stringify([entry]) } });
          }
        }
      } else {
        const values = question.type === "select" || question.type === "multi_select"
          ? (question.options ?? []).map(getQuestionOptionValue)
          : [question.type === "date" ? "2026-12-20" : "Beispieltext"];
        for (const value of values) cases.push({ label: `${question.id}=${value}`, answers: { ...gateAnswers(block, question.id), [question.id]: value } });
      }
      for (const { label, answers } of cases) {
        const outputs = GERIATRIC_CHECK_VARIANTS.map((variantId) => {
          const result = project(answers, variantId);
          checked += 1;
          if (result.outputStatus === "unconfigured") problems.push(`${variantId} ${label}: nicht konfiguriert`);
          inspect(`${variantId} ${label}`, result.compactText);
          return result.compactText.trim();
        });
        if (outputs.every((text) => !text)) silent.push(label);
      }
    }
  }
  expect(problems).toEqual([]);
  expect(silent).toMatchSnapshot("Antworten ohne eigene Ausgabe");
  expect(checked).toBeGreaterThan(300);
});

describe("guarded package management", () => {
  const template = { id: geriatricCheckTemplateId(practiceId), practice_id: practiceId, name: GERIATRIC_CHECK_NAME };
  const templates = { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() };
  const blocks = { findMany: jest.fn(), create: jest.fn(), update: jest.fn() };
  const writes = [templates.create, templates.update, blocks.create, blocks.update];

  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.$transaction as jest.Mock).mockImplementation((callback) => callback({ practiceDocumentationTemplate: templates, practiceDocumentationBlock: blocks }));
    templates.findUnique.mockResolvedValue(null);
    templates.findMany.mockResolvedValue([]);
    blocks.findMany.mockResolvedValue([]);
  });

  it("installs once, with stable IDs and both output variants", async () => {
    await expect(manageGeriatricCheckStandard(practiceId, "install")).resolves.toMatchObject({ status: "installed" });
    expect(blocks.create).toHaveBeenCalledTimes(definitions.length);
    expect(blocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      id: `${geriatricCheckTemplateId(practiceId)}_check`,
      definition: expect.objectContaining({ outputVariants: expect.objectContaining({
        patientenbrief: expect.objectContaining({ documentationSegments: expect.arrayContaining([expect.objectContaining({ kind: "conditionalFieldList" })]) }),
      }) }),
    }) });
    expect(templates.create).toHaveBeenCalledWith({ data: expect.objectContaining({ id: template.id, block_layout: expect.objectContaining({ outputVariantIds: [...GERIATRIC_CHECK_VARIANTS] }) }) });
    writes.forEach((write) => write.mockClear());
    templates.findUnique.mockResolvedValue(template);
    await expect(manageGeriatricCheckStandard(practiceId, "install")).resolves.toMatchObject({ status: "already_installed" });
    writes.forEach((write) => expect(write).not.toHaveBeenCalled());
  });

  it("rejects same-name templates and pre-existing package IDs without writes", async () => {
    templates.findMany.mockResolvedValueOnce([{ id: "custom", name: GERIATRIC_CHECK_NAME }]);
    await expect(manageGeriatricCheckStandard(practiceId, "install")).resolves.toMatchObject({ status: "conflict" });
    blocks.findMany.mockResolvedValueOnce([{ id: definitions[0].definition.block.id, practice_id: practiceId }]);
    await expect(manageGeriatricCheckStandard(practiceId, "install")).resolves.toMatchObject({ status: "conflict" });
    writes.forEach((write) => expect(write).not.toHaveBeenCalled());
  });

  it("requires a fresh preview and rejects shared blocks, including inactive templates", async () => {
    templates.findUnique.mockResolvedValue(template);
    const preview = await manageGeriatricCheckStandard(practiceId, "preview");
    if (preview.status !== "ready") throw new Error("Missing replacement preview");
    templates.findMany.mockResolvedValueOnce([{ id: "inactive", name: "Andere Vorlage", is_active: false, block_layout: [{ blockId: definitions[0].definition.block.id }] }]);
    await expect(manageGeriatricCheckStandard(practiceId, preview)).resolves.toMatchObject({ status: "conflict", message: expect.stringContaining("Andere Vorlage") });
    templates.findUnique.mockResolvedValueOnce({ ...template, name: "Zwischenzeitlich geändert" });
    await expect(manageGeriatricCheckStandard(practiceId, preview)).resolves.toMatchObject({ status: "conflict" });
    writes.forEach((write) => expect(write).not.toHaveBeenCalled());
    await expect(manageGeriatricCheckStandard(practiceId, preview)).resolves.toMatchObject({ status: "replaced", templateId: template.id });
    expect(templates.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: template.id, practice_id: practiceId } }));
    expect(prisma.$transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });

  it("requires an authorized practice role and a confirmation on the replacement route", async () => {
    const request = (method: string, body?: unknown) => new NextRequest("http://localhost/api/practice/documentation-library/geriatric-check", { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    (requirePracticeRole as jest.Mock).mockResolvedValueOnce({ error: NextResponse.json({}, { status: 403 }) });
    expect((await POST(request("POST"))).status).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(requirePracticeRole).toHaveBeenCalledWith(expect.anything(), [PracticeRole.OWNER, PracticeRole.ADMIN]);
    (requirePracticeRole as jest.Mock).mockResolvedValue({ account: { current_practice: { id: practiceId } } });
    expect((await PUT(request("PUT", {}))).status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    templates.findUnique.mockResolvedValue({ ...template, practice_id: "another" });
    expect((await GET(request("GET"))).status).toBe(409);
    writes.forEach((write) => expect(write).not.toHaveBeenCalled());
  });

  it("does not report success or write the template when a transactional block write fails", async () => {
    templates.findUnique.mockResolvedValue(template);
    const preview = await manageGeriatricCheckStandard(practiceId, "preview");
    if (preview.status !== "ready") throw new Error("Missing replacement preview");
    blocks.create.mockRejectedValueOnce(new Error("transaction failed"));
    await expect(manageGeriatricCheckStandard(practiceId, preview)).rejects.toThrow("transaction failed");
    expect(templates.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });
});