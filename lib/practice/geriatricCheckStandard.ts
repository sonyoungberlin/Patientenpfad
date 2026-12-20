import {
  buildPracticeDocumentationBlockDefinition,
  validatePracticeDocumentationBlock,
  type PracticeDocumentationAdditionalFieldInput,
  type PracticeDocumentationBlockInput,
  type PracticeDocumentationOutputVariantInput,
  type PracticeDocumentationSegmentInput,
  type PracticeDocumentationVariantOutputTextInput,
} from "./documentationBlocks";
import type { InternalBlockPlacement } from "@/lib/questionnaire/internalBlockLayout";
import type { Condition } from "@/lib/questionnaire/conditionalLogic";

export const GERIATRIC_CHECK_KEY = "geriatric-check";
export const GERIATRIC_CHECK_NAME = "Geriatrischer Kurzcheck und Versorgungsplanung";
export const GERIATRIC_CHECK_VARIANTS = ["patientenbrief", "krankenblatt"] as const;

type Field = PracticeDocumentationAdditionalFieldInput & { id: string };
type Segs = string | PracticeDocumentationSegmentInput[];
type Choice = readonly [value: string, label: string, letter?: Segs, chart?: Segs];
type ListText = { pre: Segs; post?: string; conj?: "and" | "or" };
type Entry = {
  field: Field;
  choices?: readonly Choice[];
  list?: { letter: ListText; chart: ListText };
  letter?: Segs;
  chart?: Segs;
};
type Section = InternalBlockPlacement["section"];
type Block = { key: string; title: string; section: Section; entries: Entry[]; repeatable?: boolean; intro?: string };

const none = { outputMode: "none" } as const;
const gate = (showForFieldId: string, ...showForOptionValues: string[]) => ({ showForFieldId, showForOptionValues });
const special = { disclosureLabel: "Besondere Vereinbarungen" };
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function segments(text: Segs): PracticeDocumentationSegmentInput[] {
  return typeof text === "string" ? [{ kind: "text", text }] : text;
}

// Bedingte Segmente kennen nur positive Treffer; Folgefragen werden deshalb als Anhang der führenden Antwort formuliert.
const when = (fieldId: string, optionValue: string, text: Segs): PracticeDocumentationSegmentInput =>
  ({ kind: "conditional", fieldId, optionValue, segments: segments(text) });
const ref = (fieldId: string): PracticeDocumentationSegmentInput => ({ kind: "answerRef", fieldId });
const answer = (prefix: string, id: string, suffix = "."): PracticeDocumentationSegmentInput[] =>
  [{ kind: "text", text: prefix }, ref(id), { kind: "text", text: suffix }];

function select(id: string, label: string, choices: readonly Choice[], config: Partial<Field> = {}): Entry {
  return { field: { id, label, type: "select", options: choices.map(([value, text]) => ({ value, label: text })), ...config }, choices };
}

function multi(
  id: string,
  label: string,
  choices: readonly Choice[],
  letter: ListText,
  chart: ListText,
  config: Partial<Field> = {},
): Entry {
  return {
    field: { id, label, type: "multi_select", options: choices.map(([value, text]) => ({ value, label: text })), ...config },
    choices,
    list: { letter, chart },
  };
}

function detail(id: string, label: string, letter?: Segs, chart?: Segs, config: Partial<Field> = {}): Entry {
  return { field: { id, label, type: "text", maxLength: 240, ...config }, letter, chart };
}

const frag = (value: string, label: string, letter = label, chart = letter): Choice => [value, label, letter, chart];

function asOutput(text?: Segs): PracticeDocumentationVariantOutputTextInput {
  if (text === undefined) return none;
  return typeof text === "string" ? { documentationText: text } : { documentationSegments: text };
}

function variant(entries: Entry[], chart: boolean, repeatable?: boolean, introductionText?: string): PracticeDocumentationOutputVariantInput {
  const fieldTexts: NonNullable<PracticeDocumentationOutputVariantInput["fieldTexts"]> = {};
  const optionTexts: NonNullable<PracticeDocumentationOutputVariantInput["optionTexts"]> = {};
  const textOf = (choice: Choice) => chart ? choice[3] ?? choice[2] : choice[2];
  for (const entry of entries) {
    const { field, choices } = entry;
    if (field.type === "multi_select") {
      const out = chart ? entry.list!.chart : entry.list!.letter;
      optionTexts[field.id] = Object.fromEntries(choices!.map((choice) => [choice[0], asOutput(textOf(choice))]));
      fieldTexts[field.id] = {
        documentationSegments: [
          ...segments(out.pre),
          { kind: "selectedOptionList", fieldId: field.id, ...(out.conj ? { conjunction: out.conj } : {}) },
          ...(out.post ? [{ kind: "text" as const, text: out.post }] : []),
        ],
      };
    } else if (choices && repeatable) {
      optionTexts[field.id] = Object.fromEntries(choices.map((choice) => [choice[0], asOutput(textOf(choice))]));
    } else if (choices) {
      // Einfachauswahlen werden als Feldtext in Eingabereihenfolge ausgegeben; so bleiben zusammengehörige Sätze benachbart.
      optionTexts[field.id] = Object.fromEntries(choices.map(([value]) => [value, none]));
      const spoken = choices.flatMap((choice) => {
        const text = textOf(choice);
        return text === undefined ? [] : [when(field.id, choice[0], text)];
      });
      fieldTexts[field.id] = spoken.length ? { documentationSegments: spoken } : none;
    } else {
      const text = chart ? entry.chart ?? entry.letter : entry.letter;
      fieldTexts[field.id] = text === undefined ? none : { documentationSegments: segments(text) };
    }
  }
  return repeatable
    ? {
      outputFormat: "prose",
      ...(introductionText ? { introductionText } : {}),
      repeatableGroups: { __primary: { itemType: "listItem", fieldTexts, optionTexts } },
    }
    : { outputFormat: "prose", fieldTexts, optionTexts };
}

const aidFragments: Choice[] = [
  frag("stick", "Gehstock", "einen Gehstock", "Gehstock"),
  frag("crutches", "Unterarmgehstützen"),
  frag("rollator", "Rollator", "einen Rollator", "Rollator"),
  frag("wheelchair", "Rollstuhl", "einen Rollstuhl", "Rollstuhl"),
  ["other", "Sonstige"],
];

const supportFragments: Choice[] = [
  frag("family", "Angehörige"),
  frag("nursing", "Pflegedienst", "einen Pflegedienst", "Pflegedienst"),
  frag("household", "Haushaltshilfe", "eine Haushaltshilfe", "Haushaltshilfe"),
  frag("facility", "Pflegeeinrichtung", "eine Pflegeeinrichtung", "Pflegeeinrichtung"),
  ["other", "Weitere Unterstützung"],
];

const detailGate = gate("gc_details", "open");

function course(at: string, chartName: string): Choice[] {
  return [
    ["normal", "Keine relevante Auffälligkeit", `${at} bestehen keine relevanten Auffälligkeiten.`, `${chartName} ohne relevante Auffälligkeit.`],
    ["stable", "Bekannt und unverändert", `${at} bestehen bekannte, unveränderte Einschränkungen.`, `${chartName} bekannt, unverändert.`],
    ["improved", "Gebessert", `${at} haben sich die bekannten Einschränkungen gebessert.`, `${chartName} gebessert.`],
    ["worse", "Neu oder zunehmend", `${at} bestehen neue oder zunehmende Auffälligkeiten.`, `${chartName}: neu/zunehmend auffällig.`],
    ["unknown", "Nicht beurteilbar", `Ob ${lowerFirst(at)} Auffälligkeiten bestehen, war nicht beurteilbar.`, `${chartName} nicht beurteilbar.`],
  ];
}

const painTails = (letter: boolean) => ([
  ["none", letter ? " – die Auswirkungen auf den Alltag sind nicht relevant" : ", ohne relevante Alltagsauswirkung"],
  ["present", letter ? " – sie wirken sich relevant auf den Alltag aus" : ", Alltagsauswirkung relevant"],
  ["unknown", letter ? " – die Auswirkungen auf den Alltag waren nicht beurteilbar" : ", Alltagsauswirkung nicht beurteilbar"],
] as const).map(([value, text]) => when("gc_pain_impact", value, text));

const painSentence = (base: string, letter: boolean): PracticeDocumentationSegmentInput[] =>
  [{ kind: "text", text: base }, ...painTails(letter), { kind: "text", text: "." }];

const painChoices: Choice[] = [
  ["normal", "Keine relevante Auffälligkeit", "Es bestehen keine relevanten Schmerzen.", "Keine relevanten Schmerzen."],
  ["stable", "Bekannt und unverändert", painSentence("Die bekannten Schmerzen sind unverändert", true), painSentence("Schmerzen bekannt, unverändert", false)],
  ["improved", "Gebessert", painSentence("Die Schmerzen haben sich gebessert", true), painSentence("Schmerzen gebessert", false)],
  ["worse", "Neu oder zunehmend", painSentence("Es bestehen neue oder zunehmende Schmerzen", true), painSentence("Schmerzen neu/zunehmend", false)],
  ["unknown", "Nicht beurteilbar", "Ob relevante Schmerzen bestehen, war nicht beurteilbar.", "Schmerzen nicht beurteilbar."],
];

const fallTails = (many: boolean, letter: boolean) => ([
  ["none", letter ? ", ohne sich dabei zu verletzen" : ", ohne Verletzung"],
  ["injury", letter ? " und haben sich dabei verletzt" : ", mit Verletzung"],
  ["unknown", letter ? (many ? "; ob es dabei zu Verletzungen kam, ist nicht bekannt" : "; ob es dabei zu einer Verletzung kam, ist nicht bekannt") : ", Verletzung unbekannt"],
] as const).map(([value, text]) => when("gc_injury", value, text));

const fallSentence = (base: string, many: boolean, letter: boolean): PracticeDocumentationSegmentInput[] =>
  [{ kind: "text", text: base }, ...fallTails(many, letter), { kind: "text", text: "." }];

const fallChoices: Choice[] = [
  ["none", "Keine", "Sie sind in den vergangenen zwölf Monaten nicht gestürzt.", "Keine Stürze in den letzten 12 Monaten."],
  ["one", "Ein Sturz", fallSentence("Sie sind in den vergangenen zwölf Monaten einmal gestürzt", false, true), fallSentence("Ein Sturz in den letzten 12 Monaten", false, false)],
  ["several", "Mehrere Stürze", fallSentence("Sie sind in den vergangenen zwölf Monaten mehrfach gestürzt", true, true), fallSentence("Mehrere Stürze in den letzten 12 Monaten", true, false)],
  ["unknown", "Unbekannt", "Ob Sie in den vergangenen zwölf Monaten gestürzt sind, ist nicht bekannt.", "Stürze in den letzten 12 Monaten unbekannt."],
];

function coverage(id: string, label: string, subject: string, middle: string, chartName: string, care = false) {
  return select(id, label, [
    care
      ? ["independent", "Keine pflegerische Versorgung erforderlich", "Eine pflegerische Versorgung ist nicht erforderlich.", "Keine Pflege erforderlich."]
      : ["independent", "Selbstständig sichergestellt", `${subject} ist eigenständig sichergestellt.`, `${chartName} selbstständig gesichert.`],
    ["supported", "Durch Unterstützung sichergestellt", `${subject} ist durch Unterstützung sichergestellt.`, `${chartName} durch Hilfe gesichert.`],
    ["gap", "Nicht ausreichend sichergestellt", `${subject} ist derzeit nicht ausreichend sichergestellt.`, `${chartName} nicht ausreichend gesichert.`],
    ["unknown", "Nicht beurteilbar", `Ob ${middle} sichergestellt ist, war nicht beurteilbar.`, `${chartName}: Sicherstellung nicht beurteilbar.`],
  ], gate("gc_coverage", "details"));
}

const coverageFields = [
  coverage("gc_meds", "Medikamenteneinnahme", "Ihre Medikamenteneinnahme", "Ihre Medikamenteneinnahme", "Medikation"),
  coverage("gc_hygiene", "Körperpflege und Hygiene", "Ihre Körperpflege", "Ihre Körperpflege", "Hygiene"),
  coverage("gc_food_care", "Essen und Trinken", "Ihre Versorgung mit Nahrung und Flüssigkeit", "Ihre Versorgung mit Nahrung und Flüssigkeit", "Ernährung/Trinken"),
  coverage("gc_nursing_care", "Notwendige pflegerische Versorgung", "Die notwendige pflegerische Versorgung", "die notwendige pflegerische Versorgung", "Pflege", true),
];

function communication(id: string, label: string, subject: string): Entry {
  return select(id, label, [
    ["direct", "Direkt möglich", `${subject} ist direkt möglich.`, `${label} direkt möglich.`],
    ["support", "Mit Unterstützung möglich", `${subject} ist mit Unterstützung möglich.`, `${label} mit Unterstützung möglich.`],
    ["unavailable", "Derzeit nicht möglich", `${subject} ist derzeit nicht möglich.`, `${label} derzeit nicht möglich.`],
    ["unknown", "Nicht beurteilt", `${subject} wurde nicht beurteilt.`, `${label} nicht beurteilt.`],
  ], gate("gc_communication", "open"));
}

const timeLabels = ["Sofort", "Innerhalb einer Woche", "Innerhalb von zwei Wochen", "Innerhalb eines Monats", "Innerhalb von drei Monaten", "Innerhalb von sechs Monaten"];
const timeChart = ["sofort", "1 Wo.", "2 Wo.", "1 Mon.", "3 Mon.", "6 Mon."];
const statusTails = [
  ["discussed", "Besprochen", "besprochen"], ["recommended", "Empfohlen", "empfohlen"], ["agreed", "Vereinbart", "vereinbart"],
  ["deferred", "Zurückgestellt", "derzeit zurückgestellt"], ["declined", "Nicht gewünscht", "derzeit nicht gewünscht"],
] as const;

function measureLine(base: string, chart: boolean): PracticeDocumentationSegmentInput[] {
  return [
    { kind: "text", text: base },
    ...timeLabels.map((label, index) => when("gc_measure_time", `time_${index}`, chart ? ` (${timeChart[index]})` : ` ${lowerFirst(label)}`)),
    ...statusTails.map(([value, , tail]) => when("gc_measure_status", value, ` – ${tail}`)),
    { kind: "text", text: "." },
  ];
}

const measureBases: ReadonlyArray<readonly [value: string, label: string, letter: string, chart: string]> = [
  ["apply", "Pflegegrad-Erstantrag", "Pflegegrad-Erstantrag", "Pflegegrad-Erstantrag"],
  ["upgrade", "Höherstufung", "Höherstufung des Pflegegrads", "Pflegegrad-Höherstufung"],
  ["aids", "Hilfsmittelversorgung anpassen", "Anpassung der Hilfsmittelversorgung", "Hilfsmittelversorgung anpassen"],
  ["home", "Häusliche Unterstützung anpassen", "Anpassung der häuslichen Unterstützung", "Häusliche Unterstützung anpassen"],
  ["continue", "Bestehende pflegerische Maßnahmen fortführen", "Fortführung der bestehenden pflegerischen Maßnahmen", "Bestehende pflegerische Maßnahmen fortführen"],
  ["geriatrics", "Weitere geriatrische Abklärung", "Weitere geriatrische Abklärung", "Weitere geriatrische Abklärung"],
  ["function", "Weitere funktionelle Abklärung", "Weitere funktionelle Abklärung", "Weitere funktionelle Abklärung"],
  ["meds", "Medikamentöse Therapie prüfen/anpassen", "Überprüfung oder Anpassung der medikamentösen Therapie", "Medikamentöse Therapie prüfen/anpassen"],
  ["therapy", "Heilmittel besprechen", "Besprechung von Heilmitteln", "Heilmittel besprochen"],
  ["specialist", "Fachärztliche Mitbeurteilung", "Fachärztliche Mitbeurteilung", "Fachärztliche Mitbeurteilung"],
  ["other", "Sonstige Maßnahme", "Weitere Maßnahme", "Sonstige Maßnahme"],
];

const actors = {
  patient: ["Patient", "Sie", true], family: ["Angehörige", "Ihre Angehörigen", true], nursing: ["Pflegedienst", "Ihr Pflegedienst", false],
  practice: ["Hausarztpraxis", "Unsere Praxis", false], specialist: ["Facharztpraxis", "Die Facharztpraxis", false], together: ["Gemeinsam", "Die Beteiligten", true],
} as const;
const how = (actor: string) => actor === "patient" ? " selbst" : actor === "together" ? " gemeinsam" : "";

function task(id: string, label: string, types: string[], sentence: (subject: string, plural: boolean, actor: string) => string): Entry {
  return select(id, label, Object.entries(actors).map(([value, [actorLabel, subject, plural]]): Choice =>
    [value, actorLabel, sentence(subject, plural, value), `${label}: ${actorLabel}.`]), { ...special, ...gate("gc_measure_type", ...types) });
}

const testLabels = ["Timed Up and Go", "Chair-Rise-Test", "Handkraftmessung", "Uhrentest", "DemTect", "MMST", "MoCA"];
const testResult: PracticeDocumentationSegmentInput[] = [
  ...testLabels.map((label, index) => when("gc_test_name", `test_${index}`, label)),
  when("gc_test_name", "other", [ref("gc_test_other")]),
  { kind: "text", text: ": " }, ref("gc_test_result"), { kind: "text", text: "." },
];

const blocks: Block[] = [
  { key: "situation", title: "Lebenssituation", section: 1, entries: [
    select("gc_home", "Wie wohnen Sie?", [
      ["alone", "Alleinlebend", "Sie leben allein.", "Lebt allein."],
      ["partner", "Mit Partner", "Sie leben mit Ihrer Partnerin oder Ihrem Partner zusammen.", "Lebt mit Partner/in."],
      ["family", "Mit Familie", "Sie leben mit Ihrer Familie zusammen.", "Lebt mit Familie."],
      ["assisted", "Betreutes Wohnen", "Sie leben im betreuten Wohnen.", "Betreutes Wohnen."],
      ["facility", "Pflegeeinrichtung", "Sie leben in einer Pflegeeinrichtung.", "Lebt in Pflegeeinrichtung."],
      ["other", "Sonstige Wohnform"],
    ]),
    detail("gc_home_other", "Sonstige Wohnform", answer("Sie leben in folgender Wohnform: ", "gc_home_other"), answer("Wohnform: ", "gc_home_other"), gate("gc_home", "other")),
    select("gc_independence", "Wie selbstständig gelingt die Selbstversorgung insgesamt?", [
      ["independent", "Vollständig selbstständig", "Ihre Selbstversorgung gelingt selbstständig.", "Selbstversorgung selbstständig."],
      ["difficult", "Erschwert selbstständig", "Ihre Selbstversorgung gelingt selbstständig, ist aber erschwert.", "Selbstversorgung selbstständig, erschwert."],
      ["partial", "Teilweise auf Hilfe angewiesen", "Bei der Selbstversorgung benötigen Sie teilweise Hilfe.", "Selbstversorgung: teilweise Hilfe."],
      ["dependent", "Umfassend auf Hilfe angewiesen", "Bei der Selbstversorgung benötigen Sie umfassende Hilfe.", "Selbstversorgung: umfassende Hilfe."],
      ["unknown", "Nicht beurteilbar", "Die Selbstversorgung war nicht beurteilbar.", "Selbstversorgung nicht beurteilbar."],
    ]),
    select("gc_grade", "Aktueller Pflegegrad", [
      ["none", "Keiner", "Es besteht kein Pflegegrad.", "Kein PG."],
      ...[1, 2, 3, 4, 5].map((grade): Choice => [String(grade), String(grade), `Es besteht Pflegegrad ${grade}.`, `PG ${grade}.`]),
      ["unknown", "Unbekannt", "Der Pflegegrad ist nicht bekannt.", "PG unbekannt."],
    ]),
    select("gc_grade_process", "Pflegegradverfahren", [
      ["apply", "Erstantrag gestellt", "Ein Erstantrag auf Pflegegrad wurde gestellt.", "PG-Erstantrag gestellt."],
      ["upgrade", "Höherstufung beantragt", "Eine Höherstufung des Pflegegrads wurde beantragt.", "PG-Höherstufung beantragt."],
      ["denied", "Antrag abgelehnt", "Der Antrag auf Pflegegrad wurde abgelehnt.", "PG-Antrag abgelehnt."],
      ["never", "Bisher kein Antrag", "Bisher wurde kein Antrag auf Pflegegrad gestellt.", "Bisher kein PG-Antrag."],
      ["closed", "Kein laufendes Verfahren", "Ein Pflegegradverfahren läuft derzeit nicht.", "Kein laufendes PG-Verfahren."],
      ["unknown", "Unbekannt", "Der Stand des Pflegegradverfahrens ist nicht bekannt.", "PG-Verfahren unbekannt."],
    ]),
    select("gc_support", "Wie ist Ihre aktuelle Unterstützung?", [
      ["none", "Keine erforderlich", "Sie benötigen derzeit keine Unterstützung.", "Keine Hilfe erforderlich."],
      ["present", "Vorhanden", "Sie erhalten Unterstützung.", "Hilfe vorhanden."],
      ["insufficient", "Vorhanden, aber nicht ausreichend", "Die bestehende Unterstützung reicht derzeit nicht aus.", "Hilfe vorhanden, nicht ausreichend."],
      ["missing", "Benötigt, derzeit nicht vorhanden", "Sie benötigen Unterstützung, erhalten diese aber derzeit nicht.", "Benötigte Hilfe fehlt."],
      ["unknown", "Nicht beurteilbar", "Die Unterstützungssituation war nicht beurteilbar.", "Hilfebedarf nicht beurteilbar."],
    ]),
    multi("gc_support_people", "Wer unterstützt Sie?", supportFragments,
      { pre: [when("gc_support", "present", "Diese erfolgt durch "), when("gc_support", "insufficient", "Diese erfolgt bisher durch ")], post: "." },
      { pre: "Durch ", post: "." }, gate("gc_support", "present", "insufficient")),
    detail("gc_support_other", "Weitere Unterstützung", answer("Weitere Unterstützung besteht durch ", "gc_support_other"), answer("Weitere Hilfe: ", "gc_support_other"), gate("gc_support_people", "other")),
    select("gc_contacts", "Soziale Kontakte", [
      ["present", "Kontakte vorhanden", "Sie haben soziale Kontakte.", "Soziale Kontakte vorhanden."],
      ["few", "Kaum oder keine Kontakte", "Sie haben derzeit kaum oder keine sozialen Kontakte.", "Kaum/keine sozialen Kontakte."],
      ["unknown", "Nicht beurteilbar", "Die sozialen Kontakte waren nicht beurteilbar.", "Soziale Kontakte nicht beurteilbar."],
    ]),
    multi("gc_contact_people", "Welche Kontakte oder Aktivitäten?", [
      frag("family", "Familie", "Ihre Familie", "Familie"), frag("friends", "Freunde"), frag("neighbors", "Nachbarn"), frag("activities", "soziale Aktivitäten"),
    ], { pre: "Diese bestehen über ", post: "." }, { pre: "Kontakte über ", post: "." }, gate("gc_contacts", "present")),
  ] },
  { key: "representation", title: "Vertretung und Schwerbehinderung", section: 1, entries: [
    multi("gc_representation", "Rechtliche Vertretung", [
      frag("proxy", "Vorsorgevollmacht", "eine Vorsorgevollmacht", "Vorsorgevollmacht"), frag("legal", "rechtliche Betreuung", "eine rechtliche Betreuung", "rechtliche Betreuung"),
    ], { pre: "Als rechtliche Vertretung ist dokumentiert: ", post: "." }, { pre: "Vertretung: ", post: "." }),
    detail("gc_proxy_person", "Bevollmächtigte Person", answer("Bevollmächtigte Person: ", "gc_proxy_person"), answer("Bevollmächtigte Person: ", "gc_proxy_person"), gate("gc_representation", "proxy")),
    detail("gc_legal_person", "Name der Betreuungsperson", answer("Name der Betreuungsperson: ", "gc_legal_person"), answer("Name der Betreuungsperson: ", "gc_legal_person"), gate("gc_representation", "legal")),
    select("gc_gdb", "Grad der Behinderung (GdB)", [
      ...[20, 30, 40, 50, 60, 70, 80, 90, 100].map((degree): Choice => [String(degree), String(degree), `Der Grad der Behinderung beträgt ${degree}.`, `GdB ${degree}.`]),
      ["unknown", "Unbekannt", "Der Grad der Behinderung ist nicht bekannt.", "GdB unbekannt."],
    ]),
    multi("gc_markers", "Merkzeichen", [
      ...(["G", "aG", "B", "H", "Bl", "Gl", "TBl", "RF"] as const).map((marker) => frag(marker.toLowerCase(), marker)),
      frag("first", "1. Kl.", "1. Klasse"), ["other", "Sonstiges"],
    ], { pre: "Dokumentierte Merkzeichen: ", post: "." }, { pre: "Merkzeichen: ", post: "." }),
    detail("gc_marker_other", "Weiteres Merkzeichen", answer("Weiteres Merkzeichen: ", "gc_marker_other"), answer("Weiteres Merkzeichen: ", "gc_marker_other"), gate("gc_markers", "other")),
  ] },
  { key: "check", title: "Geriatrischer Kurzcheck", section: 2, entries: [
    select("gc_check", "Was ergab der heutige Kurzcheck?", [
      ["stable", "Keine relevanten neuen oder zunehmenden Auffälligkeiten in den heute beurteilten Bereichen", "In den heute beurteilten Bereichen wurden keine relevanten neuen oder zunehmenden Auffälligkeiten festgestellt.", "Kurzcheck heute ohne relevante neue/zunehmende Auffälligkeiten."],
      ["worse", "Relevante neue oder zunehmende Auffälligkeiten", "Im heutigen Kurzcheck wurden relevante neue oder zunehmende Auffälligkeiten festgestellt.", "Kurzcheck: relevante neue/zunehmende Auffälligkeiten."],
      ["unknown", "Gesamteindruck nicht beurteilbar", "Ein Gesamteindruck war im heutigen Kurzcheck nicht beurteilbar.", "Kurzcheck: Gesamteindruck nicht beurteilbar."],
    ]),
    select("gc_mobility", "Mobilität", [
      ["normal", "Keine relevante Einschränkung", "Ihre Mobilität ist nicht relevant eingeschränkt.", "Mobilität nicht relevant eingeschränkt."],
      ["stable", "Bekannt und unverändert eingeschränkt", "Ihre bekannten Mobilitätseinschränkungen sind unverändert.", "Mobilität unverändert eingeschränkt."],
      ["improved", "Gebessert", "Ihre Mobilität hat sich gebessert.", "Mobilität gebessert."],
      ["worse", "Neu oder zunehmend eingeschränkt", "Ihre Mobilität ist neu oder zunehmend eingeschränkt.", "Mobilität neu/zunehmend eingeschränkt."],
      ["unknown", "Nicht beurteilbar", "Ihre Mobilität war heute nicht beurteilbar.", "Mobilität nicht beurteilbar."],
    ]),
    select("gc_aid_status", "Mobilitätshilfen", [
      ["none", "Keine", "Sie nutzen keine Mobilitätshilfe.", "Keine Mobilitätshilfe."],
      ["present", "Vorhanden", "Sie nutzen Hilfsmittel zur Fortbewegung.", "Mobilitätshilfe vorhanden."],
      ["unknown", "Unbekannt", "Ob Sie eine Mobilitätshilfe nutzen, ist nicht bekannt.", "Mobilitätshilfe unbekannt."],
    ]),
    multi("gc_aids", "Welche Mobilitätshilfen nutzen Sie?", aidFragments,
      { pre: "Dabei handelt es sich um ", post: "." }, { pre: "Art: ", post: "." }, gate("gc_aid_status", "present")),
    detail("gc_aid_other", "Sonstige Mobilitätshilfe", answer("Weitere Mobilitätshilfe: ", "gc_aid_other"), answer("Weitere Mobilitätshilfe: ", "gc_aid_other"), gate("gc_aids", "other")),
    select("gc_falls", "Stürze in den vergangenen zwölf Monaten", fallChoices),
    select("gc_injury", "Verletzung infolge eines Sturzes?", [
      ["none", "Keine Verletzung"], ["injury", "Verletzung"], ["unknown", "Unbekannt"],
    ], gate("gc_falls", "one", "several")),
    select("gc_fall_risk", "Aktuelle Sturzgefahr", [
      ["normal", "Nicht erhöht", "Ihre aktuelle Sturzgefahr ist nicht erhöht.", "Sturzgefahr nicht erhöht."],
      ["high", "Erhöht", "Ihre aktuelle Sturzgefahr ist erhöht.", "Sturzgefahr erhöht."],
      ["unknown", "Nicht beurteilbar", "Ihre aktuelle Sturzgefahr war nicht beurteilbar.", "Sturzgefahr nicht beurteilbar."],
    ]),
    select("gc_details", "Weitere Einzelbereiche erfassen", [["open", "Einzelbereiche anzeigen"]]),
    select("gc_gait", "Gangunsicherheit", [
      ["normal", "Sicher", "Ihr Gang ist sicher.", "Gang sicher."],
      ["stable", "Bekannt unsicher", "Die bekannte Gangunsicherheit ist unverändert.", "Gangunsicherheit unverändert."],
      ["improved", "Gangunsicherheit gebessert", "Ihre Gangunsicherheit hat sich gebessert.", "Gangunsicherheit gebessert."],
      ["worse", "Neu oder zunehmend unsicher", "Ihr Gang ist neu oder zunehmend unsicher.", "Gangunsicherheit neu/zunehmend."],
      ["unknown", "Nicht beurteilbar", "Ihr Gang war nicht beurteilbar.", "Gang nicht beurteilbar."],
    ], detailGate),
    select("gc_dizziness", "Schwindel", [
      ["normal", "Kein relevanter Schwindel", "Sie haben keinen relevanten Schwindel.", "Kein relevanter Schwindel."],
      ["stable", "Bekannt unverändert", "Ihr bekannter Schwindel ist unverändert.", "Schwindel unverändert."],
      ["improved", "Gebessert", "Ihr Schwindel hat sich gebessert.", "Schwindel gebessert."],
      ["worse", "Neu oder zunehmend", "Sie haben neuen oder zunehmenden Schwindel.", "Schwindel neu/zunehmend."],
      ["unknown", "Nicht beurteilbar", "Ob Schwindel besteht, war nicht beurteilbar.", "Schwindel nicht beurteilbar."],
    ], detailGate),
    select("gc_cognition", "Kognition und Orientierung", course("Bei Gedächtnis und Orientierung", "Gedächtnis/Orientierung"), detailGate),
    multi("gc_cognition_detail", "Was fällt auf?", [frag("memory", "Gedächtnis"), frag("orientation", "Orientierung"), frag("decisions", "Entscheidungen im Alltag")],
      { pre: "Konkret betrifft dies ", post: "." }, { pre: "Betrifft: ", post: "." }, gate("gc_cognition", "worse")),
    select("gc_mood", "Stimmung und Antrieb", course("Bei Stimmung und Antrieb", "Stimmung/Antrieb"), detailGate),
    multi("gc_mood_detail", "Was fällt auf?", [
      frag("depressed", "gedrückte Stimmung", "eine gedrückte Stimmung", "gedrückte Stimmung"), frag("drive", "verminderter Antrieb", "einen verminderten Antrieb", "verminderter Antrieb"),
    ], { pre: "Konkret betrifft dies ", post: "." }, { pre: "Betrifft: ", post: "." }, gate("gc_mood", "worse")),
    select("gc_food", "Ernährung und Flüssigkeitsaufnahme", course("Bei der Ernährung und Flüssigkeitsaufnahme", "Ernährung/Flüssigkeit"), detailGate),
    multi("gc_food_detail", "Was fällt auf?", [
      frag("food", "verminderte Nahrungsaufnahme", "eine verminderte Nahrungsaufnahme", "verminderte Nahrungsaufnahme"),
      frag("drink", "verminderte Trinkmenge", "eine verminderte Trinkmenge", "verminderte Trinkmenge"),
      frag("weight", "unbeabsichtigter Gewichtsverlust", "einen unbeabsichtigten Gewichtsverlust", "unbeabsichtigter Gewichtsverlust"),
    ], { pre: "Konkret betrifft dies ", post: "." }, { pre: "Betrifft: ", post: "." }, gate("gc_food", "stable", "worse")),
    select("gc_swallow", "Schluckstörungen", course("Beim Schlucken", "Schlucken"), detailGate),
    select("gc_continence", "Kontinenz", course("Bei der Kontinenz", "Kontinenz"), detailGate),
    select("gc_pain", "Relevante Schmerzen", painChoices, detailGate),
    select("gc_pain_impact", "Auswirkung auf den Alltag", [
      ["none", "Keine relevante Alltagsauswirkung"], ["present", "Relevante Alltagsauswirkung"], ["unknown", "Nicht beurteilbar"],
    ], gate("gc_pain", "stable", "improved", "worse")),
    select("gc_vision", "Sehen", course("Beim Sehen", "Sehen"), detailGate),
    select("gc_hearing", "Hören", course("Beim Hören", "Hören"), detailGate),
    detail("gc_check_note", "Individuelle Besonderheit", answer("Ergänzend: ", "gc_check_note"), answer("Ergänzung: ", "gc_check_note"), detailGate),
  ] },
  { key: "tests", title: "Tatsächlich durchgeführte geriatrische Tests", section: 2, repeatable: true, intro: "Folgende Tests wurden durchgeführt:", entries: [
    select("gc_test_name", "Welcher Test wurde durchgeführt?", [
      ...testLabels.map((label, index): Choice => [`test_${index}`, label]), ["other", "Sonstiger Test"],
    ], { required: true }),
    detail("gc_test_other", "Testbezeichnung", undefined, undefined, { ...gate("gc_test_name", "other"), required: true }),
    detail("gc_test_result", "Ergebnis, ggf. mit Einheit", testResult, testResult, { required: true }),
    detail("gc_test_date", "Testdatum", answer("Durchgeführt am ", "gc_test_date"), answer("Datum: ", "gc_test_date"), { type: "date" }),
  ] },
  { key: "coverage", title: "Sicherstellung der Versorgung", section: 2, entries: [
    select("gc_coverage", "Wie ist die Versorgung sichergestellt?", [
      ["independent", "Medikamenteneinnahme, Körperpflege, Essen und Trinken eigenständig sichergestellt; keine pflegerische Versorgung erforderlich",
        "Ihre Medikamenteneinnahme, Körperpflege sowie Ernährung und Flüssigkeitsversorgung sind eigenständig sichergestellt. Eine pflegerische Versorgung ist nicht erforderlich.",
        "Medikation, Hygiene, Ernährung und Trinken eigenständig gesichert; keine pflegerische Versorgung erforderlich."],
      ["supported", "Medikamenteneinnahme, Körperpflege, Essen und Trinken sowie notwendige Pflege durch bestehende Unterstützung sichergestellt",
        "Ihre Medikamenteneinnahme, Körperpflege, Ernährung und Flüssigkeitsversorgung sowie die notwendige pflegerische Versorgung sind durch die bestehende Unterstützung sichergestellt.",
        "Medikation, Hygiene, Ernährung/Trinken und notwendige Pflege durch Hilfe gesichert."],
      ["details", "Einzelbereiche dokumentieren"],
    ]),
    ...coverageFields,
    detail("gc_coverage_note", "Besonderheit zur Versorgungslücke", answer("Ergänzend zur Versorgung: ", "gc_coverage_note"), answer("Versorgungslücke: ", "gc_coverage_note")),
  ] },
  { key: "communication", title: "Verständigung und Mitwirkung", section: 2, entries: [
    select("gc_communication", "Verständigung und Mitwirkung (optional)", [["open", "Angaben erfassen"]]),
    select("gc_language", "Sprachbarriere", [
      ["none", "Keine relevante", "Es besteht keine relevante Sprachbarriere.", "Keine relevante Sprachbarriere."],
      ["present", "Besteht", "Bei der Verständigung besteht eine Sprachbarriere.", "Sprachbarriere."],
      ["unknown", "Nicht beurteilbar", "Ob eine Sprachbarriere besteht, war nicht beurteilbar.", "Sprachbarriere nicht beurteilbar."],
    ], gate("gc_communication", "open")),
    multi("gc_interpretation", "Sprachmittlung", [
      frag("family", "eine Bezugsperson", "eine Bezugsperson", "Bezugsperson"), frag("professional", "professionelle Sprachmittlung", "eine professionelle Sprachmittlung", "professionelle Sprachmittlung"),
    ], { pre: "Zur Verständigung erfolgt Unterstützung durch ", post: "." }, { pre: "Durch ", post: "." }, gate("gc_language", "present")),
    communication("gc_in_person", "Persönliche Verständigung", "Die persönliche Verständigung"),
    communication("gc_phone", "Telefonische Verständigung", "Die telefonische Verständigung"),
    communication("gc_digital", "Digitale Kommunikation", "Die digitale Kommunikation"),
    select("gc_adherence", "Unterstützung bei der Umsetzung medizinischer Empfehlungen", [
      ["none", "Nicht erforderlich", "Bei der Umsetzung medizinischer Empfehlungen benötigen Sie keine Unterstützung.", "Umsetzung ohne Hilfe möglich."],
      ["helpful", "Hilfreich", "Unterstützung bei der Umsetzung medizinischer Empfehlungen ist hilfreich.", "Umsetzungshilfe hilfreich."],
      ["needed", "Erforderlich", "Bei der Umsetzung medizinischer Empfehlungen benötigen Sie Unterstützung.", "Umsetzungshilfe nötig."],
      ["unknown", "Nicht beurteilbar", "Der Unterstützungsbedarf bei der Umsetzung war nicht beurteilbar.", "Umsetzungshilfe nicht beurteilbar."],
    ], gate("gc_communication", "open")),
    multi("gc_adherence_support", "Wer kann dabei unterstützen?", [
      frag("family", "Angehörige"), frag("nursing", "Pflegedienst", "den Pflegedienst", "Pflegedienst"),
      frag("practice", "Hausarztpraxis", "die Hausarztpraxis", "Hausarztpraxis"), frag("other", "weitere Unterstützung"),
    ], { pre: "Die Unterstützung kann durch ", post: " erfolgen." }, { pre: "Durch ", post: "." }, gate("gc_adherence", "helpful", "needed")),
  ] },
  { key: "assessment", title: "Ärztliche Gesamteinschätzung", section: 3, entries: [
    select("gc_course", "Wie ist der gesundheitliche Verlauf?", [
      ["stable", "Stabil", "Ihre gesundheitliche Situation ist stabil.", "Gesundheitlich stabil."],
      ["improved", "Gebessert", "Ihre gesundheitliche Situation hat sich gebessert.", "Gesundheitlich gebessert."],
      ["observe", "Veränderungen mit Beobachtungsbedarf", "Die festgestellten Veränderungen sollen weiter beobachtet werden.", "Veränderungen mit Beobachtungsbedarf."],
      ["unknown", "Nicht beurteilbar", "Der gesundheitliche Verlauf war nicht beurteilbar.", "Verlauf nicht beurteilbar."],
    ]),
    select("gc_compensation", "Wie gut sind die bestehenden Einschränkungen ausgeglichen?", [
      ["adequate", "Ausreichend", "Ihre bestehenden Einschränkungen sind ausreichend ausgeglichen.", "Ausreichend kompensiert."],
      ["partial", "Teilweise ausreichend", "Ihre bestehenden Einschränkungen sind teilweise ausgeglichen.", "Teilweise kompensiert."],
      ["inadequate", "Nicht ausreichend", "Ihre bestehenden Einschränkungen sind nicht ausreichend ausgeglichen.", "Nicht ausreichend kompensiert."],
      ["unknown", "Nicht beurteilbar", "Wie gut die Einschränkungen ausgeglichen sind, war nicht beurteilbar.", "Kompensation nicht beurteilbar."],
    ]),
    select("gc_need", "Besteht aktueller Handlungsbedarf?", [
      ["none", "Kein zusätzlicher Handlungsbedarf", "Aktuell besteht kein zusätzlicher Handlungsbedarf.", "Kein zusätzlicher Handlungsbedarf."],
      ["check", "Medizinische Abklärung", "Eine weitere medizinische Abklärung ist erforderlich.", "Medizinischer Abklärungsbedarf."],
      ["adjust", "Versorgung anpassen", "Die bisherige Versorgung muss angepasst werden.", "Versorgung anpassen."],
      ["both", "Medizinische Abklärung und Versorgungsanpassung", "Eine weitere medizinische Abklärung und eine Anpassung der bisherigen Versorgung sind erforderlich.", "Abklärungsbedarf; Versorgung anpassen."],
      ["unknown", "Nicht beurteilbar", "Der aktuelle Handlungsbedarf war nicht beurteilbar.", "Handlungsbedarf nicht beurteilbar."],
    ]),
  ] },
  { key: "continuation", title: "Weitere Versorgung und Rezeptanfragen", section: 3, entries: [
    select("gc_continuation", "Was wurde zur bisherigen Versorgung vereinbart?", [
      ["unchanged", "Unverändert fortführen", "Die bisherige Versorgung kann unverändert fortgeführt werden.", "Versorgung unverändert fortführen."],
      ["adjusted", "Mit Anpassungen fortführen", "Die bisherige Versorgung wird mit Anpassungen fortgeführt.", "Versorgung mit Anpassungen fortführen."],
      ["open", "Nicht festgelegt", "Zur Fortführung der bisherigen Versorgung wurde keine Vereinbarung getroffen.", "Fortführung nicht festgelegt."],
    ]),
    multi("gc_prescriptions", "Welche Wege für Rezeptanfragen wurden ausdrücklich besprochen?", [
      frag("patient", "Patient selbstständig", "selbst", "Patient selbst"), frag("family", "Angehörige", "über Ihre Angehörigen", "Angehörige"), frag("nursing", "Pflegedienst", "über Ihren Pflegedienst", "Pflegedienst"),
    ], { pre: "Wie besprochen können Sie Rezeptanfragen ", post: " stellen.", conj: "or" }, { pre: "Besprochene Rezeptwege: ", post: ".", conj: "or" }),
  ] },
  { key: "measures", title: "Besprochene Maßnahmen", section: 3, repeatable: true, intro: "Zum weiteren Vorgehen haben wir Folgendes besprochen:", entries: [
    select("gc_measure_type", "Welche Maßnahme wurde besprochen?",
      measureBases.map(([value, label, letter, chart]): Choice => [value, label, measureLine(letter, false), measureLine(chart, true)]), { required: true }),
    detail("gc_measure_other", "Sonstige Maßnahme", answer("Dazu haben wir besprochen: ", "gc_measure_other"), answer("Maßnahme: ", "gc_measure_other"), { ...gate("gc_measure_type", "other"), required: true }),
    select("gc_measure_status", "Tatsächlicher Stand", statusTails.map(([value, label]): Choice => [value, label])),
    multi("gc_measure_aids", "Welche Hilfsmittel sind betroffen?", aidFragments, { pre: "Dies betrifft ", post: "." }, { pre: "Hilfsmittel: ", post: "." }, gate("gc_measure_type", "aids")),
    detail("gc_measure_aids_other", "Sonstiges Hilfsmittel", answer("Weiteres Hilfsmittel: ", "gc_measure_aids_other"), answer("Weiteres Hilfsmittel: ", "gc_measure_aids_other"), gate("gc_measure_aids", "other")),
    multi("gc_measure_home", "Welche häusliche Hilfe ist betroffen?", [
      frag("family", "Angehörige"), frag("nursing", "Pflegedienst", "den Pflegedienst", "Pflegedienst"), frag("household", "Haushaltshilfe", "die Haushaltshilfe", "Haushaltshilfe"),
      frag("advice", "Pflegeberatung", "die Pflegeberatung", "Pflegeberatung"), frag("other", "sonstige Hilfe"),
    ], { pre: "Dies betrifft die Unterstützung durch ", post: "." }, { pre: "Hilfe: ", post: "." }, gate("gc_measure_type", "home")),
    select("gc_measure_time", "Besprochener Zeitrahmen", [
      ...timeLabels.map((label, index): Choice => [`time_${index}`, label]), ["other", "Individuell"],
    ], gate("gc_measure_type", ...measureBases.map(([value]) => value).filter((value) => value !== "continue"))),
    detail("gc_measure_time_other", "Individueller Zeitrahmen", answer("Zeitrahmen: ", "gc_measure_time_other"), answer("Zeitrahmen: ", "gc_measure_time_other"), gate("gc_measure_time", "other")),
    task("gc_task_apply", "Antrag stellen", ["apply", "upgrade"], (subject, plural, actor) => `${subject} ${plural ? "stellen" : "stellt"} den Antrag${how(actor)}.`),
    task("gc_task_assist", "Beim Antrag unterstützen", ["apply", "upgrade"], (subject, plural, actor) => actor === "patient"
      ? "Sie wirken bei der Antragstellung mit."
      : `${subject} ${plural ? "unterstützen" : "unterstützt"} Sie${how(actor)} bei der Antragstellung.`),
    task("gc_task_aids", "Hilfsmittelversorgung abstimmen", ["aids"], (subject, plural, actor) => `${subject} ${plural ? "stimmen" : "stimmt"} die Hilfsmittelversorgung${how(actor)} ab.`),
    task("gc_task_home", "Häusliche Hilfe abstimmen", ["home", "continue"], (subject, plural, actor) => `${subject} ${plural ? "stimmen" : "stimmt"} die häusliche Hilfe${how(actor)} ab.`),
    task("gc_task_check", "Abklärung oder Termin organisieren", ["geriatrics", "function", "specialist"], (subject, plural, actor) => `${subject} ${plural ? "organisieren" : "organisiert"} die Abklärung oder den Termin${how(actor)}.`),
    select("gc_measure_decision", "Ausdrückliche Patientenentscheidung", [
      ["agree", "Einverstanden", "Sie sind mit dieser Maßnahme einverstanden.", "Einverstanden."],
      ["partial", "Teilweise einverstanden", "Sie sind mit dieser Maßnahme teilweise einverstanden.", "Teilweise einverstanden."],
      ["undecided", "Noch unentschlossen", "Sie haben sich noch nicht entschieden.", "Unentschlossen."],
      ["time", "Bedenkzeit gewünscht", "Sie möchten sich Bedenkzeit nehmen.", "Bedenkzeit gewünscht."],
      ["declined", "Abgelehnt", "Sie lehnen diese Maßnahme ab.", "Abgelehnt."],
    ], special),
    detail("gc_measure_agreement", "Individuelle Vereinbarung", answer("Besonders vereinbart: ", "gc_measure_agreement"), answer("Vereinbarung: ", "gc_measure_agreement"), special),
  ] },
  { key: "control", title: "Nächste persönliche ärztliche Kontrolle", section: 3, entries: [
    select("gc_control", "Wann ist die nächste persönliche hausärztliche Kontrolle vorgesehen?", [
      ...([[1, "einem Monat"], [3, "drei Monaten"], [6, "sechs Monaten"], [12, "zwölf Monaten"]] as const).map(([months, label]): Choice =>
        [String(months), `In ${label}`, `Die nächste persönliche hausärztliche Kontrolle ist in ${label} vorgesehen.`, `Persönliche HA-Kontrolle in ${months} Mon.`]),
      ["need", "Bei Bedarf", "Eine persönliche hausärztliche Kontrolle erfolgt bei Bedarf.", "Persönliche HA-Kontrolle bei Bedarf."],
      ["other", "Individuelle Vereinbarung"],
    ]),
    detail("gc_control_other", "Individueller Zeitpunkt oder Zeitraum", answer("Nächste persönliche hausärztliche Kontrolle: ", "gc_control_other"), answer("Persönliche HA-Kontrolle: ", "gc_control_other"), gate("gc_control", "other")),
  ] },
];

export const geriatricCheckTemplateId = (practiceId: string) => `standard_${GERIATRIC_CHECK_KEY}_${practiceId}`;
const blockId = (practiceId: string, key: string) => `${geriatricCheckTemplateId(practiceId)}_${key}`;

export function geriatricCheckPlacements(practiceId: string): InternalBlockPlacement[] {
  return blocks.map(({ key, section }, order) => ({ blockId: blockId(practiceId, key), section, order }));
}

export function buildGeriatricCheckDefinitions(practiceId: string) {
  return blocks.map(({ key, title, entries, repeatable, intro }) => {
    const input: PracticeDocumentationBlockInput = {
      title,
      blockType: repeatable ? "repeatable" : "text",
      additionalFields: entries.map(({ field }) => field),
      outputVariants: {
        patientenbrief: variant(entries, false, repeatable, intro),
        krankenblatt: variant(entries, true, repeatable),
      },
    };
    const validation = validatePracticeDocumentationBlock(input, 32);
    if (!validation.ok) throw new Error(`${title}: ${validation.error}`);
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    definition.block.id = blockId(practiceId, key);
    if (repeatable) {
      definition.questions[0].id = `gc_${key}_entries`;
      definition.block.questionIds = [definition.questions[0].id];
    } else {
      definition.questions.shift();
      definition.block.questionIds.shift();
      const primary = entries[0].field;
      const blockType = primary.type === "multi_select" ? "list" : "selection";
      definition.visibleType = blockType;
      validation.value.blockType = blockType;
      for (const outputVariant of Object.values(definition.outputVariants ?? {})) {
        if (outputVariant.optionTexts) {
          outputVariant.optionTexts = Object.fromEntries(Object.entries(outputVariant.optionTexts)
            .map(([id, options]) => [id === primary.id ? "__primary" : id, options]));
        }
      }
      const byId = new Map(entries.map(({ field }) => [field.id, field]));
      function triggers(field: Field): Condition[][] {
        if (field.id === "gc_coverage_note") {
          return coverageFields.flatMap(({ field: source }) => triggers(source).map((conditions): Condition[] => [...conditions, {
            target: { kind: "question", questionId: source.id }, operator: "equals", value: "gap",
          }]));
        }
        const source = field.showForFieldId && byId.get(field.showForFieldId);
        if (!source) return [[]];
        return triggers(source).flatMap((parents) => (field.showForOptionValues ?? []).map((value): Condition[] => [...parents, {
          target: { kind: "question", questionId: source.id }, operator: source.type === "multi_select" ? "contains" : "equals", value,
        }]));
      }
      definition.block.conditionalRules = entries.flatMap(({ field }) => triggers(field)
        .filter((conditions) => conditions.length > 0)
        .map((conditions) => ({ action: "showQuestion", targetId: field.id, condition: conditions.length === 1 ? conditions[0] : { mode: "AND", conditions } })));
    }
    return { input: validation.value, definition };
  });
}
