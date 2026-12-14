import type {
  PracticeDocumentationAdditionalFieldInput,
  PracticeDocumentationBlockInput,
  PracticeDocumentationFieldOptionInput,
  PracticeDocumentationOutputVariantInput,
  PracticeDocumentationSegmentInput,
  PracticeDocumentationVariantOutputTextInput,
} from "@/lib/practice/documentationBlocks";
import {
  buildPracticeDocumentationBlockDefinition,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import type { ConditionalRule } from "@/lib/questionnaire/conditionalLogic";
import type { InternalBlockPlacement } from "@/lib/questionnaire/internalBlockLayout";
import type { PracticeDocumentationOutputVariantId } from "@/lib/practice/documentationTemplates";

export const FUNCTIONAL_SUPPORT_STANDARD_KEY = "functional-support";
export const FUNCTIONAL_SUPPORT_STANDARD_NAME = "Funktionelle Einschränkungen und Unterstützungsbedarf";

type BlockInput = {
  key: string;
  section: 1 | 2 | 3;
  input: PracticeDocumentationBlockInput;
};

type OutputOverrides = {
  primary?: Record<string, string | null>;
  fields?: Record<string, string | { prefix: string; suffix?: string } | null>;
  choices?: Record<string, Record<string, string | null>>;
  repeatable?: PracticeDocumentationOutputVariantInput["repeatableGroups"];
};

const noneOutput: PracticeDocumentationVariantOutputTextInput = { outputMode: "none" };

function outputText(text: string): PracticeDocumentationVariantOutputTextInput {
  return { outputMode: "text", documentationText: text };
}

function answerText(prefix: string, fieldId: string, suffix = ""): PracticeDocumentationVariantOutputTextInput {
  const documentationSegments: PracticeDocumentationSegmentInput[] = [
    { kind: "text", text: prefix },
    { kind: "answerRef", fieldId },
    ...(suffix ? [{ kind: "text" as const, text: suffix }] : []),
  ];
  return { outputMode: "text", documentationSegments };
}

function options(values: readonly string[]): PracticeDocumentationFieldOptionInput[] {
  return values.map((value) => ({ value, label: value }));
}

function field(
  id: string,
  label: string,
  type: PracticeDocumentationAdditionalFieldInput["type"],
  values: readonly string[] = [],
  showForFieldId?: string,
  showForOptionValues?: string[],
): PracticeDocumentationAdditionalFieldInput {
  return {
    id,
    label,
    type,
    required: false,
    ...(values.length > 0 ? { options: options(values) } : {}),
    ...(showForFieldId ? { showForFieldId } : {}),
    ...(showForOptionValues ? { showForOptionValues } : {}),
  };
}

function configuredInput(
  title: string,
  prompt: string,
  primaryType: "selection" | "list",
  primaryOptions: readonly string[],
  additionalFields: PracticeDocumentationAdditionalFieldInput[],
  overrides: OutputOverrides = {},
): PracticeDocumentationBlockInput {
  const primaryIds = new Map(primaryOptions.map((label, index) => [label, `choice_${index + 1}`]));
  const normalizedAdditionalFields = additionalFields.map((additional) => {
    const usesPrimary = !additional.showForFieldId || additional.showForFieldId === "__primary";
    if (!usesPrimary) return additional;
    const showForOptionValues = additional.showForOptionValues ?? primaryOptions;
    return {
      ...additional,
      showForOptionValues: showForOptionValues.map((value) => primaryIds.get(value) ?? value),
    };
  });
  const allChoices: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {
    __primary: Object.fromEntries([...primaryIds.values()].map((value) => [value, noneOutput])),
  };
  for (const additional of normalizedAdditionalFields) {
    if (additional.type === "select" || additional.type === "multi_select") {
      allChoices[additional.id!] = Object.fromEntries((additional.options ?? []).map((option) => [option.value ?? option.label, noneOutput]));
    }
  }
  for (const [fieldId, entries] of Object.entries(overrides.choices ?? {})) {
    allChoices[fieldId] = Object.fromEntries(Object.entries(entries).map(([value, text]) => [
      value,
      text === null ? noneOutput : outputText(text),
    ]));
  }
  if (overrides.primary) {
    allChoices.__primary = Object.fromEntries(Object.entries(overrides.primary).map(([value, text]) => [
      primaryIds.get(value) ?? value,
      text === null ? noneOutput : outputText(text),
    ]));
  }
  const fieldTexts = Object.fromEntries(normalizedAdditionalFields
    .filter((additional) => additional.type !== "select" && additional.type !== "multi_select")
    .map((additional) => [additional.id!, noneOutput]));
  for (const [fieldId, text] of Object.entries(overrides.fields ?? {})) {
    fieldTexts[fieldId] = text === null
      ? noneOutput
      : typeof text === "string"
        ? answerText(text, fieldId)
        : answerText(text.prefix, fieldId, text.suffix);
  }
  const outputVariant: PracticeDocumentationOutputVariantInput = {
    outputFormat: "prose",
    optionTexts: allChoices,
    ...(Object.keys(fieldTexts).length > 0 ? { fieldTexts } : {}),
    ...(overrides.repeatable ? { repeatableGroups: overrides.repeatable } : {}),
  };
  return {
    title,
    text: prompt,
    blockType: primaryType,
    required: false,
    options: primaryOptions.map((label, index) => ({ value: `choice_${index + 1}`, label, documentationText: label })),
    additionalFields: normalizedAdditionalFields,
    outputVariants: { patientenbrief: outputVariant },
  };
}

const yesNoUnclear = ["ja", "nein", "unklar"] as const;
const areaAnswers = ["Ja", "Nein – Gesamter Bereich uneingeschränkt", "Unklar"] as const;
const sourceOptions = ["Eigenanamnese", "Fremdanamnese", "Ärztlicher Befund"] as const;
const functionalCodes = ["S", "E", "H", "A", "T", "V", "U", "–"] as const;
const functionalCodeLabels = [
  "Selbstständig",
  "Selbstständig, aber erschwert",
  "Selbstständig mit Hilfsmittel",
  "Anleitung oder Beaufsichtigung erforderlich",
  "Teilweise körperliche Hilfe erforderlich",
  "Weitgehende oder vollständige Übernahme",
  "Nicht beurteilbar",
  "Nicht zutreffend",
] as const;
const functionalOptions = functionalCodes.map((value, index) => ({ value, label: functionalCodeLabels[index]! }));
export const FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS = Object.fromEntries(
  functionalOptions.map(({ value, label }) => [value, label]),
) as Record<(typeof functionalCodes)[number], string>;
const helpFrequency = ["Mehrmals täglich", "Täglich", "Mehrmals wöchentlich", "Wöchentlich oder seltener", "Unregelmäßig", "Unklar"] as const;
const supportRequiredCodes = ["A", "T", "V"] as const;
const aidAndHelpCodes = ["H", "A", "T", "V"] as const;
const deviceOptions = [
  "Gehstock / Unterarmgehstützen", "Rollator", "Rollstuhl", "Orthese / Prothese",
  "Dusch- / Badehilfe", "Toilettenhilfe", "Pflegebett / Transferhilfe", "Greif- / Anziehhilfe",
  "Seh- / Hörhilfe", "Inkontinenz- / Stomahilfsmittel", "Kommunikationshilfe", "Hausnotruf", "Sonstige",
] as const;

const areas = [
  {
    key: "mobility",
    section: 2 as const,
    title: "A. Mobilität und Körperhaltung",
    prompt: "Wie selbstständig können Sie sich bewegen und Ihre Körperposition verändern? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["mobility_bed_position", "Im Bett die Position verändern"],
      ["mobility_transfer", "Aufstehen und Umsetzen, z. B. Bett oder Stuhl"],
      ["mobility_indoor", "Innerhalb der Wohnung fortbewegen"],
      ["mobility_stairs", "Treppen steigen"],
      ["mobility_outdoor", "Außerhalb der Wohnung fortbewegen"],
    ],
  },
  {
    key: "self-care",
    section: 2 as const,
    title: "B. Körperpflege und Selbstversorgung",
    prompt: "Wie selbstständig können Sie sich körperlich versorgen? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["selfcare_wash", "Waschen, Duschen oder Baden"],
      ["selfcare_dress", "An- und Auskleiden"],
      ["selfcare_toilet", "Toilette benutzen und Ausscheidung versorgen"],
      ["selfcare_eat", "Essen"],
      ["selfcare_drink", "Trinken"],
    ],
  },
  {
    key: "arms-senses",
    section: 2 as const,
    title: "C. Arm-, Hand- und Sinnesfunktionen",
    prompt: "Wie gut können Sie Ihre Hände und Sinnesfunktionen im Alltag einsetzen? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["senses_grip", "Greifen, Festhalten und Gegenstände bedienen"],
      ["senses_see", "Alltagsrelevante Informationen sehen bzw. lesen"],
      ["senses_hear", "Gespräche hören und verstehen"],
    ],
  },
  {
    key: "cognition",
    section: 2 as const,
    title: "D. Kognition und Kommunikation",
    prompt: "Wie gut kommen Sie mit Informationen und Entscheidungen im Alltag zurecht? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["cognition_orient", "Sich zeitlich und örtlich orientieren"],
      ["cognition_remember", "Wichtige Informationen und Absprachen behalten"],
      ["cognition_decide", "Alltägliche Entscheidungen treffen und Gefahren erkennen"],
      ["cognition_communicate", "Bedürfnisse mitteilen und Aufforderungen verstehen"],
    ],
  },
  {
    key: "psychological",
    section: 2 as const,
    title: "E. Psychische Funktionen und Verhalten",
    prompt: "Können Sie Ihren Alltag trotz psychischer Beschwerden selbstständig bewältigen? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["psychological_anxiety", "Mit Ängsten und psychischer Belastung umgehen"],
      ["psychological_motivation", "Sich zu notwendigen Tätigkeiten motivieren"],
      ["psychological_behavior", "Verhalten und nächtliche Unruhe selbst regulieren"],
    ],
  },
  {
    key: "therapy",
    section: 2 as const,
    title: "F. Krankheits- und Therapieanforderungen",
    prompt: "Können Sie notwendige medizinische Maßnahmen selbstständig durchführen oder organisieren? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["therapy_medicines", "Medikamente richtig einnehmen und dosieren"],
      ["therapy_measurements", "Verordnete Messungen und Behandlungen durchführen"],
      ["therapy_devices", "Medizinische Geräte und körpernahe Hilfsmittel handhaben"],
      ["therapy_appointments", "Notwendige Arzt- und Therapietermine wahrnehmen"],
    ],
  },
  {
    key: "participation",
    section: 2 as const,
    title: "G. Alltagsgestaltung und soziale Teilhabe",
    prompt: "Können Sie Ihren Tagesablauf und Ihre sozialen Aktivitäten selbstständig gestalten? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["participation_routine", "Tagesablauf planen und umsetzen"],
      ["participation_sleep", "Ruhe- und Schlafzeiten gestalten"],
      ["participation_social", "Sich selbst beschäftigen und soziale Kontakte pflegen"],
    ],
  },
  {
    key: "household",
    section: 2 as const,
    title: "H. Haushaltsführung und komplexe Alltagstätigkeiten",
    prompt: "Welche Aufgaben der selbstständigen Lebensführung können Sie bewältigen? Bestehen Einschränkungen in diesem Bereich?",
    tasks: [
      ["household_shop_cook", "Einkaufen und Mahlzeiten zubereiten"],
      ["household_clean_laundry", "Wohnung reinigen und Wäsche versorgen"],
      ["household_transport", "Verkehrsmittel nutzen und Wege organisieren"],
      ["household_admin", "Schriftverkehr, Finanzen und organisatorische Angelegenheiten erledigen"],
    ],
  },
] as const;

const blockInputs: BlockInput[] = [];

const basisSourceOptions = ["Eigenanamnese", "Fremdanamnese", "Eigen- und Fremdanamnese", "Ausschließlich Aktenlage"] as const;
const basisFields = [
  field("informant_relation", "In welcher Beziehung stehen Sie zur betroffenen Person?", "select", ["Angehörige", "Pflegeperson", "Gesetzliche Betreuung", "Sonstige Bezugsperson"], "__primary", ["Fremdanamnese", "Eigen- und Fremdanamnese"]),
  field("living_situation", "Wie ist die aktuelle Wohnsituation?", "select", ["Alleinlebend", "Mit Angehörigen / Partner", "Betreutes Wohnen / Wohngruppe", "Stationäre Einrichtung", "Sonstige"]),
  field("limitation_duration", "Seit wann bestehen relevante Einschränkungen?", "select", ["Keine", "Unter 4 Wochen", "1 bis unter 6 Monate", "6 Monate oder länger", "Unklar"]),
];
blockInputs.push({
  key: "basis",
  section: 1,
  input: configuredInput(
    "Erhebungsgrundlage und Kontext",
    "Woher stammen die Angaben?",
    "selection",
    basisSourceOptions,
    basisFields,
    {
      primary: {
        Eigenanamnese: "Die Angaben beruhen auf Eigenanamnese.",
        Fremdanamnese: "Die Angaben beruhen auf Fremdanamnese.",
        "Eigen- und Fremdanamnese": "Die Angaben beruhen auf Eigen- und Fremdanamnese.",
        "Ausschließlich Aktenlage": "Die Angaben beruhen ausschließlich auf Aktenlage.",
      },
      choices: {
        informant_relation: {
          "Angehörige": "Die Fremdangaben stammen von Angehörigen.",
          "Pflegeperson": "Die Fremdangaben stammen von der Pflegeperson.",
          "Gesetzliche Betreuung": "Die Fremdangaben stammen aus der gesetzlichen Betreuung.",
          "Sonstige Bezugsperson": "Die Fremdangaben stammen von einer sonstigen Bezugsperson.",
        },
        living_situation: {
          "Alleinlebend": "Die betroffene Person lebt allein.",
          "Mit Angehörigen / Partner": "Die betroffene Person lebt mit Angehörigen oder Partner.",
          "Betreutes Wohnen / Wohngruppe": "Die betroffene Person lebt im betreuten Wohnen oder in einer Wohngruppe.",
          "Stationäre Einrichtung": "Die betroffene Person lebt in einer stationären Einrichtung.",
          "Sonstige": "Die Wohnsituation wurde als sonstige angegeben.",
        },
        limitation_duration: {
          "Keine": "Es bestehen nach Angabe keine relevanten Einschränkungen.",
          "Unter 4 Wochen": "Die relevanten Einschränkungen bestehen seit weniger als vier Wochen.",
          "1 bis unter 6 Monate": "Die relevanten Einschränkungen bestehen seit einem bis unter sechs Monaten.",
          "6 Monate oder länger": "Die relevanten Einschränkungen bestehen seit sechs Monaten oder länger.",
          "Unklar": "Die Dauer der relevanten Einschränkungen ist unklar.",
        },
      },
    },
  ),
});

const symptomOptions = [
  "Schmerzen", "Kraftminderung / Lähmung", "Bewegungseinschränkung", "Gang- oder Gleichgewichtsstörung",
  "Luftnot / verminderte Belastbarkeit", "Erschöpfung / Fatigue", "Seh- oder Hörstörung",
  "Gedächtnis- / Orientierungsstörung", "Psychische Beschwerden", "Sonstige",
] as const;
blockInputs.push({
  key: "symptoms",
  section: 1,
  input: configuredInput(
    "Gesundheitliche Beschwerden",
    "Liegen gesundheitliche Beschwerden vor?",
    "selection",
    yesNoUnclear,
    [
      field("reported_symptoms", "Welche gesundheitlichen Probleme stehen im Vordergrund?", "multi_select", symptomOptions, "__primary", ["ja"]),
      field("reported_symptoms_other", "Sonstige gesundheitliche Beschwerden", "text", [], "reported_symptoms", ["Sonstige"]),
    ],
    {
      primary: { ja: null, nein: "Es wurden keine gesundheitlichen Beschwerden angegeben.", unklar: "Angaben zu gesundheitlichen Beschwerden sind unklar." },
      choices: {
        reported_symptoms: Object.fromEntries(symptomOptions.map((value) => [value, `Als gesundheitliche Beschwerde wird ${value.toLowerCase()} angegeben.`])),
      },
      fields: { reported_symptoms_other: "Als weitere gesundheitliche Beschwerde wird angegeben: " },
    },
  ),
});

const activityFields: Array<{ areaKey: string; fieldId: string; label: string }> = [];
for (const area of areas) {
  const areaFields: PracticeDocumentationAdditionalFieldInput[] = [];
  const taskOutputs: Record<string, Record<string, string | null>> = {};
  const activityChoices: Record<string, Record<string, string | null>> = {};
  const activityFieldOutputs: Record<string, string | null> = {};
  for (const [fieldId, label] of area.tasks) {
    activityFields.push({ areaKey: area.key, fieldId, label });
    const taskField = field(fieldId, label, "select", [], "__primary", ["Ja"]);
    taskField.options = functionalOptions;
    areaFields.push(taskField);
    taskOutputs[fieldId] = Object.fromEntries(functionalCodes.map((code) => [
      code,
      code === "–" ? null : code === "S"
        ? `Die Tätigkeit „${label}“ gelingt selbstständig ohne relevante Einschränkung.`
        : code === "E"
          ? `Die Tätigkeit „${label}“ gelingt selbstständig, jedoch erschwert, verlangsamt oder unter Beschwerden.`
          : code === "H"
            ? `Die Tätigkeit „${label}“ gelingt selbstständig mithilfe eines Hilfsmittels.`
            : code === "A"
              ? `Bei der Tätigkeit „${label}“ ist personelle Anleitung, Erinnerung, Vorbereitung oder Beaufsichtigung erforderlich.`
              : code === "T"
                ? `Bei der Tätigkeit „${label}“ ist teilweise körperliche Unterstützung erforderlich.`
                : code === "V"
                  ? `Die Tätigkeit „${label}“ wird weitgehend oder vollständig durch eine andere Person übernommen.`
                  : `Die Selbstständigkeit bei der Tätigkeit „${label}“ ist unklar oder nicht beurteilbar.`,
    ]));
    const taskDevicesId = `${fieldId}_devices`;
    areaFields.push(field(taskDevicesId, `Welche Hilfsmittel werden bei folgender Tätigkeit verwendet: ${label}?`, "multi_select", deviceOptions, fieldId, [...aidAndHelpCodes]));
    activityChoices[taskDevicesId] = Object.fromEntries(deviceOptions.map((device) => [device, `Für die Tätigkeit „${label}“ wird ${device} verwendet.`]));
    const frequencyId = `${fieldId}_help_frequency`;
    areaFields.push(field(frequencyId, `Wie häufig ist bei folgender Tätigkeit personelle Unterstützung erforderlich: ${label}?`, "select", helpFrequency, fieldId, [...supportRequiredCodes]));
    activityChoices[frequencyId] = Object.fromEntries(helpFrequency.map((frequency) => [frequency, `Die Unterstützung bei der Tätigkeit „${label}“ ist ${frequency.toLowerCase()} erforderlich.`]));
  }
  const specialId = `special_${area.key}`;
  areaFields.push(field(specialId, `Besondere funktionelle Einschränkungen in diesem Bereich, z. B. Gehstrecke oder Pausenbedarf (${area.title})`, "textarea", [], "__primary", ["Ja"]));
  activityFieldOutputs[specialId] = `Besondere funktionelle Einschränkungen im Bereich ${area.title}: `;
  const overrideGateId = `source_override_${area.key}`;
  const overrideSourceId = `source_${area.key}`;
  areaFields.push(field(overrideGateId, `Weicht die Informationsquelle für diesen Funktionsbereich ab? (${area.title})`, "select", ["ja", "nein"], "__primary", ["Ja"]));
  areaFields.push(field(overrideSourceId, `Abweichende Informationsquelle (${area.title})`, "select", sourceOptions, overrideGateId, ["ja"]));
  activityChoices[overrideGateId] = { ja: null, nein: null };
  activityChoices[overrideSourceId] = Object.fromEntries(sourceOptions.map((source) => [source, `Abweichende Informationsquelle im Bereich ${area.title}: ${source}.`]));
  blockInputs.push({
    key: area.key,
    section: area.section,
    input: configuredInput(
      area.title,
      `${area.prompt} „Nein – Gesamter Bereich uneingeschränkt“ blendet die Tätigkeiten aus; bei „Ja“ werden sie eingeblendet.`,
      "selection",
      areaAnswers,
      areaFields,
      {
        primary: {
          Ja: null,
          "Nein – Gesamter Bereich uneingeschränkt": `Für den Funktionsbereich ${area.title} wurden keine Einschränkungen angegeben.`,
          Unklar: `Die Selbstständigkeit im Funktionsbereich ${area.title} ist anhand der vorliegenden Angaben nicht beurteilbar.`,
        },
        choices: { ...taskOutputs, ...activityChoices },
        fields: activityFieldOutputs,
      },
    ),
  });
}

blockInputs.push({
  key: "falls",
  section: 2,
  input: configuredInput(
    "Stürze und Sturzangst",
    "Ist die betroffene Person in den letzten zwölf Monaten gestürzt?",
    "selection",
    yesNoUnclear,
    [
      field("fall_frequency", "Wie häufig ist die betroffene Person in den letzten zwölf Monaten gestürzt?", "select", ["1", "2–3", "4 oder mehr", "Unklar"], "__primary", ["ja"]),
      field("fall_fear", "Werden Tätigkeiten oder Wege aus Angst vor einem Sturz vermieden?", "select", yesNoUnclear),
    ],
    {
      primary: { ja: null, nein: "In den letzten zwölf Monaten wurden keine Stürze angegeben.", unklar: "Angaben zu Stürzen in den letzten zwölf Monaten sind unklar." },
      choices: {
        fall_frequency: Object.fromEntries([["1", "Ein Sturz in den letzten zwölf Monaten wurde angegeben."], ["2–3", "Zwei bis drei Stürze in den letzten zwölf Monaten wurden angegeben."], ["4 oder mehr", "Vier oder mehr Stürze in den letzten zwölf Monaten wurden angegeben."], ["Unklar", "Die Häufigkeit der Stürze ist unklar."]] as const),
        fall_fear: { ja: "Tätigkeiten oder Wege werden aus Angst vor einem Sturz vermieden.", nein: "Eine Vermeidung von Tätigkeiten oder Wegen aus Sturzangst wurde verneint.", unklar: "Angaben zur Sturzangst sind unklar." },
      },
    },
  ),
});

const helpAvailability = ["Vollständig", "Teilweise", "Nicht ausreichend", "Nicht verfügbar", "Unklar"] as const;
const supportProviders = ["Angehörige / Partner", "Freunde / Nachbarn", "Ambulanter Pflegedienst", "Assistenz / Betreuungskraft", "Stationäre Versorgung", "Niemand"] as const;
const absentSupportConsequences = [
  "Tätigkeit gelingt mit größerem Aufwand", "Tätigkeit bleibt unerledigt", "Körperpflege oder Ernährung nicht ausreichend gesichert",
  "Medizinische Versorgung nicht ausreichend gesichert", "Erhöhte Sturz- oder Verletzungsgefahr", "Psychische Destabilisierung", "Sonstige Gefährdung", "Unklar",
] as const;
const supportFields = [
  field("support_providers", "Wer unterstützt die betroffene Person derzeit?", "multi_select", supportProviders, "__primary", ["Vollständig", "Teilweise", "Nicht ausreichend"]),
  field("support_absence_effect", "Was geschieht, wenn die Unterstützung ausbleibt?", "multi_select", absentSupportConsequences, "__primary", [...helpAvailability]),
  field("support_organize_help", "Kann die Person bei Bedarf selbstständig Hilfe organisieren oder einen Notruf auslösen?", "select", ["Ja", "Nur eingeschränkt", "Nein", "Unklar"], "__primary", [...helpAvailability]),
  field("night_support", "Wird nachts personelle Unterstützung benötigt?", "select", yesNoUnclear, "__primary", [...helpAvailability]),
  field("night_support_frequency", "Wie häufig ist nachts personelle Unterstützung erforderlich?", "select", ["Gelegentlich", "Regelmäßig", "Mehrmals pro Nacht", "Unklar"], "night_support", ["ja"]),
  field("caregiver_burden", "Wie stark fühlen sich die unterstützenden Angehörigen durch die Versorgung belastet?", "select", ["Keine", "Gering", "Mäßig", "Stark", "Nicht zutreffend", "Unklar"], "__primary", [...helpAvailability]),
  field("caregiver_burden_source", "Informationsquelle zur Angehörigenbelastung", "select", ["Angehörigenangabe", "Angabe der betroffenen Person", "Ärztlicher Befund"], "caregiver_burden", ["Keine", "Gering", "Mäßig", "Stark", "Unklar"]),
];
const supportPrimaryId = "support_availability";
const supportBlockInput: BlockInput = {
  key: "support",
  section: 3,
  input: configuredInput(
    "Personeller Unterstützungsbedarf",
    "Ist die erforderliche personelle Unterstützung ausreichend verfügbar?",
    "selection",
    helpAvailability,
    supportFields,
    {
      primary: {
        Vollständig: "Die erforderliche personelle Unterstützung ist vollständig verfügbar.",
        Teilweise: "Die erforderliche personelle Unterstützung ist teilweise verfügbar.",
        "Nicht ausreichend": "Die erforderliche personelle Unterstützung ist nicht ausreichend verfügbar.",
        "Nicht verfügbar": "Die erforderliche personelle Unterstützung ist nicht verfügbar.",
        Unklar: "Die Verfügbarkeit der erforderlichen personellen Unterstützung ist unklar.",
      },
      choices: {
        support_providers: Object.fromEntries(supportProviders.map((provider) => [
          provider,
          provider === "Niemand" ? "Derzeit unterstützt niemand die betroffene Person." : `Die Unterstützung erfolgt durch ${provider}.`,
        ])),
        support_absence_effect: Object.fromEntries(absentSupportConsequences.map((consequence) => [
          consequence,
          consequence === "Unklar"
            ? "Die Folgen eines Ausbleibens der Unterstützung sind unklar."
            : `Bei Ausbleiben der Unterstützung: ${consequence}.`,
        ])),
        support_organize_help: { Ja: "Die betroffene Person kann bei Bedarf selbstständig Hilfe organisieren oder einen Notruf auslösen.", "Nur eingeschränkt": "Die betroffene Person kann bei Bedarf nur eingeschränkt selbstständig Hilfe organisieren oder einen Notruf auslösen.", Nein: "Die betroffene Person kann bei Bedarf nicht selbstständig Hilfe organisieren oder einen Notruf auslösen.", Unklar: "Es ist unklar, ob die betroffene Person bei Bedarf selbstständig Hilfe organisieren oder einen Notruf auslösen kann." },
        night_support: { ja: "Nächtlicher personeller Unterstützungsbedarf wurde angegeben.", nein: "Nächtlicher personeller Unterstützungsbedarf wurde verneint.", unklar: "Angaben zum nächtlichen Unterstützungsbedarf sind unklar." },
        night_support_frequency: { Gelegentlich: "Nächtliche Unterstützung ist gelegentlich erforderlich.", Regelmäßig: "Nächtliche Unterstützung ist regelmäßig erforderlich.", "Mehrmals pro Nacht": "Nächtliche Unterstützung ist mehrmals pro Nacht erforderlich.", Unklar: "Die Häufigkeit nächtlicher Unterstützung ist unklar." },
        caregiver_burden: { Keine: "Eine Belastung der unterstützenden Angehörigen wurde nicht angegeben.", Gering: "Die unterstützenden Angehörigen berichten eine geringe Belastung.", Mäßig: "Die unterstützenden Angehörigen berichten eine mäßige Belastung.", Stark: "Die unterstützenden Angehörigen berichten eine starke Belastung.", "Nicht zutreffend": null, Unklar: "Die Belastung der unterstützenden Angehörigen ist unklar." },
        caregiver_burden_source: {
          "Angehörigenangabe": "Quelle der Angabe zur Angehörigenbelastung: Angaben der Angehörigen.",
          "Angabe der betroffenen Person": "Quelle der Angabe zur Angehörigenbelastung: Angaben der betroffenen Person.",
          "Ärztlicher Befund": "Quelle der Angabe zur Angehörigenbelastung: ärztlicher Befund.",
        },
      },
    },
  ),
};
blockInputs.push(supportBlockInput);

blockInputs.push({
  key: "equipment",
  section: 3,
  input: configuredInput(
    "Hilfsmittelversorgung",
    "Werden derzeit Hilfsmittel verwendet?",
    "selection",
    yesNoUnclear,
    [
      field("equipment_used", "Welche Hilfsmittel werden bereits verwendet?", "multi_select", deviceOptions, "__primary", ["ja"]),
      field("equipment_other", "Sonstiges verwendetes Hilfsmittel", "text", [], "equipment_used", ["Sonstige"]),
      field("equipment_need", "Bestehen Hinweise auf einen zusätzlichen Versorgungsbedarf?", "select", ["Kein zusätzlicher Bedarf erkennbar", "Erstversorgung prüfen", "Anpassung vorhandener Hilfsmittel", "Ersatzversorgung prüfen", "Einweisung / Gebrauchstraining", "Wohnraumanpassung", "Pflegehilfsmittel prüfen", "Weitere fachliche Abklärung erforderlich"]),
    ],
    {
      primary: { ja: null, nein: "Die Verwendung von Hilfsmitteln wurde verneint.", unklar: "Angaben zur Hilfsmittelnutzung sind unklar." },
      choices: {
        equipment_used: Object.fromEntries(deviceOptions.map((device) => [device, `Verwendete Hilfsmittel: ${device.toLowerCase()}.`])),
        equipment_need: Object.fromEntries(["Kein zusätzlicher Bedarf erkennbar", "Erstversorgung prüfen", "Anpassung vorhandener Hilfsmittel", "Ersatzversorgung prüfen", "Einweisung / Gebrauchstraining", "Wohnraumanpassung", "Pflegehilfsmittel prüfen", "Weitere fachliche Abklärung erforderlich"].map((value) => [value, value === "Kein zusätzlicher Bedarf erkennbar" ? null : `Als möglicher zusätzlicher Versorgungsbedarf wurde angegeben: ${value.toLowerCase()}.`])),
      },
      fields: { equipment_other: "Als weiteres Hilfsmittel wird angegeben: " },
    },
  ),
});

const nutritionBlockFields = [
  field("weight_loss_amount", "Ungewollter Gewichtsverlust, falls bekannt (kg)", "number", [], "__primary", ["ja"]),
  field("appetite_change", "War der Appetit in den letzten drei Monaten vermindert?", "select", yesNoUnclear),
  field("swallowing_gate", "Bestehen Schluckstörungen?", "select", yesNoUnclear),
  field("swallowing_types", "Wobei treten Schluckstörungen auf?", "multi_select", ["Flüssigkeiten", "Feste Nahrung", "Tabletten"], "swallowing_gate", ["ja"]),
  field("continence_gate", "Bestehen Probleme mit der Kontinenz?", "select", yesNoUnclear),
  field("continence_type", "Welche Form der Inkontinenz besteht?", "select", ["Harninkontinenz", "Stuhlinkontinenz", "Beides"], "continence_gate", ["ja"]),
];
blockInputs.push({
  key: "nutrition-continence",
  section: 3,
  input: configuredInput(
    "Ernährung, Schlucken und Kontinenz",
    "Gab es in den letzten drei Monaten einen ungewollten Gewichtsverlust?",
    "selection",
    yesNoUnclear,
    nutritionBlockFields,
    {
      primary: { ja: "Ungewollter Gewichtsverlust in den letzten drei Monaten wurde angegeben.", nein: "Ungewollter Gewichtsverlust in den letzten drei Monaten wurde verneint.", unklar: "Angaben zu ungewolltem Gewichtsverlust in den letzten drei Monaten sind unklar." },
      fields: { weight_loss_amount: "Der angegebene Gewichtsverlust beträgt (kg): " },
      choices: {
        appetite_change: { ja: "Eine Appetitminderung in den letzten drei Monaten wurde angegeben.", nein: "Eine Appetitminderung in den letzten drei Monaten wurde verneint.", unklar: "Angaben zur Appetitminderung in den letzten drei Monaten sind unklar." },
        swallowing_gate: { ja: null, nein: "Schluckstörungen wurden verneint.", unklar: "Angaben zu Schluckstörungen sind unklar." },
        swallowing_types: Object.fromEntries(["Flüssigkeiten", "Feste Nahrung", "Tabletten"].map((value) => [value, `Schluckstörungen betreffen ${value.toLowerCase()}.`])),
        continence_gate: { ja: null, nein: "Kontinenzprobleme wurden verneint.", unklar: "Angaben zu Kontinenzproblemen sind unklar." },
        continence_type: { Harninkontinenz: "Harninkontinenz wurde angegeben.", Stuhlinkontinenz: "Stuhlinkontinenz wurde angegeben.", Beides: "Harn- und Stuhlinkontinenz wurden angegeben." },
      },
    },
  ),
});

blockInputs.push({
  key: "care-grade",
  section: 3,
  input: configuredInput(
    "Bestehender Pflegegrad",
    "Besteht aktuell ein Pflegegrad?",
    "selection",
    ["Nein", "Beantragt", "Ja", "Unklar"],
    [
      field("care_grade", "Welcher Pflegegrad besteht?", "select", ["1", "2", "3", "4", "5"], "__primary", ["Ja"]),
    ],
    {
      primary: { Nein: "Ein bestehender Pflegegrad wurde verneint.", Beantragt: "Ein Pflegegrad ist beantragt.", Ja: "Ein Pflegegrad besteht.", Unklar: "Angaben zu einem bestehenden Pflegegrad sind unklar." },
      choices: {
        care_grade: {
          "1": "Der bestehende Pflegegrad ist 1.",
          "2": "Der bestehende Pflegegrad ist 2.",
          "3": "Der bestehende Pflegegrad ist 3.",
          "4": "Der bestehende Pflegegrad ist 4.",
          "5": "Der bestehende Pflegegrad ist 5.",
        },
      },
    },
  ),
});

const housingBarriers = ["Stufen am Zugang", "Treppen in der Wohnung", "Kein Aufzug", "Schmale Türen", "Schwellen", "Bad nicht barrierefrei", "Fehlende Haltegriffe", "Sonstige"] as const;
blockInputs.push({
  key: "housing-barriers",
  section: 3,
  input: configuredInput(
    "Bauliche Hindernisse",
    "Bestehen relevante bauliche Hindernisse?",
    "selection",
    yesNoUnclear,
    [
      field("housing_barriers", "Welche baulichen Hindernisse bestehen?", "multi_select", housingBarriers, "__primary", ["ja"]),
      field("housing_barriers_other", "Sonstige bauliche Hindernisse", "text", [], "housing_barriers", ["Sonstige"]),
    ],
    {
      primary: { ja: null, nein: "Relevante bauliche Hindernisse wurden verneint.", unklar: "Angaben zu baulichen Hindernissen sind unklar." },
      choices: {
        housing_barriers: Object.fromEntries(housingBarriers.map((value) => [value, value === "Sonstige" ? null : `Als bauliches Hindernis wurde angegeben: ${value.toLowerCase()}.`])),
      },
      fields: { housing_barriers_other: "Als weiteres bauliches Hindernis wird angegeben: " },
    },
  ),
});

const therapyGoals = ["Gehfähigkeit / Mobilität", "Gleichgewicht / Sturzprävention", "Kraft / Beweglichkeit", "Arm- und Handfunktion", "Selbstversorgung", "Sprache / Kommunikation", "Schluckfunktion", "Kognitive Alltagsfunktionen", "Körperliche Belastbarkeit", "Psychische Stabilität / Teilhabe"] as const;
const priorMeasures = ["Eigenübungen", "Physiotherapie", "Ergotherapie", "Stimm-, Sprech-, Sprach- oder Schlucktherapie", "Psychotherapeutische Behandlung", "Medizinische Rehabilitation", "Sonstige"] as const;
blockInputs.push({
  key: "therapy-potential",
  section: 3,
  input: configuredInput(
    "Heilmittel- und Rehabilitationspotenzial",
    "Soll therapeutisches Potenzial dokumentiert werden?",
    "selection",
    yesNoUnclear,
    [
      field("therapy_goals", "Welche Fähigkeiten sollen verbessert oder erhalten werden?", "multi_select", therapyGoals, "__primary", ["ja"]),
      field("prior_measures_gate", "Wurden bereits Maßnahmen durchgeführt?", "select", yesNoUnclear, "__primary", ["ja"]),
      field("prior_measures", "Welche Maßnahmen wurden bereits durchgeführt?", "multi_select", priorMeasures, "prior_measures_gate", ["ja"]),
      field("therapy_participation", "Ist die aktive Mitwirkung an therapeutischen Maßnahmen möglich?", "select", ["Selbstständig möglich", "Mit Anleitung / Unterstützung möglich", "Derzeit erheblich eingeschränkt", "Derzeit nicht möglich", "Unklar"], "__primary", ["ja"]),
      field("therapy_other", "Sonstige bereits durchgeführte Maßnahme", "text", [], "prior_measures", ["Sonstige"]),
    ],
    {
      primary: { ja: null, nein: "Therapeutisches Potenzial wird nicht dokumentiert.", unklar: "Angaben dazu, ob therapeutisches Potenzial dokumentiert werden soll, sind unklar." },
      choices: {
        therapy_goals: Object.fromEntries(therapyGoals.map((goal) => [goal, `Als therapeutisches Ziel wurde ${goal.toLowerCase()} benannt.`])),
        prior_measures_gate: { ja: null, nein: "Bereits durchgeführte Maßnahmen wurden verneint.", unklar: "Angaben zu bereits durchgeführten Maßnahmen sind unklar." },
        prior_measures: Object.fromEntries(priorMeasures.map((measure) => [measure, `Als bereits durchgeführte Maßnahme wurde ${measure.toLowerCase()} angegeben.`])),
        therapy_participation: Object.fromEntries(["Selbstständig möglich", "Mit Anleitung / Unterstützung möglich", "Derzeit erheblich eingeschränkt", "Derzeit nicht möglich", "Unklar"].map((value) => [value, `Die aktive Mitwirkung an therapeutischen Maßnahmen ist ${value.toLowerCase()}.`])),
      },
      fields: { therapy_other: "Als weitere bereits durchgeführte Maßnahme wird angegeben: " },
    },
  ),
});

blockInputs.push({
  key: "prognosis",
  section: 3,
  input: configuredInput(
    "Verlauf und ärztliche Prognose",
    "Wie haben sich die Einschränkungen entwickelt?",
    "selection",
    ["Stabil", "Zunehmend", "Rückläufig", "Schwankend / schubweise", "Unklar", "Nicht zutreffend"],
    [
      field("estimated_duration", "Ärztliche Einschätzung der voraussichtlichen Gesamtdauer", "select", ["Voraussichtlich unter 6 Monaten", "Voraussichtlich mindestens 6 Monate", "Dauerhaft", "Derzeit nicht abschätzbar"]),
      field("fluctuation_frequency", "Wie häufig treten Tage mit deutlich stärkerer Einschränkung auf?", "select", ["Seltener als einmal wöchentlich", "An 1–2 Tagen pro Woche", "An 3–5 Tagen pro Woche", "Fast täglich", "Unvorhersehbar / schubweise", "Nicht zutreffend"], "__primary", ["Schwankend / schubweise"]),
      field("functional_prognosis", "Ärztliche funktionelle Prognose", "select", ["Verbesserung wahrscheinlich", "Teilweise Verbesserung möglich", "Stabilisierung realistisch", "Fortschreitende Verschlechterung zu erwarten", "Derzeit nicht beurteilbar"]),
    ],
    {
      primary: Object.fromEntries(["Stabil", "Zunehmend", "Rückläufig", "Schwankend / schubweise", "Unklar", "Nicht zutreffend"].map((value) => [value, value === "Nicht zutreffend" ? null : `Verlauf der Einschränkungen: ${value.toLowerCase()}.`])),
      choices: {
        estimated_duration: Object.fromEntries(["Voraussichtlich unter 6 Monaten", "Voraussichtlich mindestens 6 Monate", "Dauerhaft", "Derzeit nicht abschätzbar"].map((value) => [value, `Ärztlich eingeschätzte voraussichtliche Gesamtdauer: ${value.toLowerCase()}.`])),
        fluctuation_frequency: Object.fromEntries(["Seltener als einmal wöchentlich", "An 1–2 Tagen pro Woche", "An 3–5 Tagen pro Woche", "Fast täglich", "Unvorhersehbar / schubweise", "Nicht zutreffend"].map((value) => [value, value === "Nicht zutreffend" ? null : `Deutlich stärkere Einschränkungen treten ${value.toLowerCase()} auf.`])),
        functional_prognosis: Object.fromEntries(["Verbesserung wahrscheinlich", "Teilweise Verbesserung möglich", "Stabilisierung realistisch", "Fortschreitende Verschlechterung zu erwarten", "Derzeit nicht beurteilbar"].map((value) => [value, `Ärztliche funktionelle Prognose: ${value.toLowerCase()}.`])),
      },
    },
  ),
});

const findingOptions = ["Gangbild auffällig", "Aufstehen / Transfer erschwert", "Stand- / Gleichgewichtsstörung", "Kraftminderung / Parese", "Gelenkbeweglichkeit eingeschränkt", "Greif- / Feinmotorik eingeschränkt", "Belastungsdyspnoe", "Neurologische Funktionsstörung", "Seh- / Hörbeeinträchtigung", "Kognitive Auffälligkeiten", "Psychopathologische Auffälligkeiten"] as const;
blockInputs.push({
  key: "clinical-findings",
  section: 3,
  input: configuredInput(
    "Ärztliche Befunde",
    "Wurde eine gezielte Funktionsuntersuchung durchgeführt?",
    "selection",
    yesNoUnclear,
    [
      field("clinical_findings_gate", "Wurden relevante funktionelle Auffälligkeiten festgestellt?", "select", yesNoUnclear, "__primary", ["ja"]),
      field("clinical_findings", "Welche funktionellen Befunde liegen vor?", "multi_select", findingOptions, "clinical_findings_gate", ["ja"]),
      field("clinical_findings_text", "Konkreter funktioneller Befund / Messwert", "textarea", [], "clinical_findings_gate", ["ja"]),
      field("history_concordance", "Übereinstimmung von Anamnese und Befund", "select", ["Weitgehend übereinstimmend", "Teilweise objektivierbar", "Abweichende Angaben zwischen Eigen- und Fremdanamnese", "Abweichungen zwischen Anamnese und Befund", "Mangels Befunden derzeit nicht beurteilbar"], "__primary", ["ja"]),
    ],
    {
      primary: { ja: null, nein: "Eine gezielte Funktionsuntersuchung erfolgte nicht.", unklar: "Angaben dazu, ob eine gezielte Funktionsuntersuchung erfolgte, sind unklar." },
      choices: {
        clinical_findings_gate: { ja: null, nein: "In den untersuchten Bereichen wurden keine relevanten funktionellen Auffälligkeiten festgestellt.", unklar: "Die Ergebnisse der Funktionsuntersuchung sind unklar." },
        clinical_findings: Object.fromEntries(findingOptions.map((value) => [value, `Bei der Untersuchung zeigte sich: ${value.toLowerCase()}.`])),
        history_concordance: Object.fromEntries(["Weitgehend übereinstimmend", "Teilweise objektivierbar", "Abweichende Angaben zwischen Eigen- und Fremdanamnese", "Abweichungen zwischen Anamnese und Befund", "Mangels Befunden derzeit nicht beurteilbar"].map((value) => [value, `Die anamnestischen Angaben und erhobenen Befunde sind ${value.toLowerCase()}.`])),
      },
      fields: { clinical_findings_text: "Bei der Untersuchung wurde folgender konkreter Funktionsbefund erhoben: " },
    },
  ),
});

const testNames = ["Timed Up and Go", "Chair-Rise-Test", "Handkraftmessung", "Kognitives Testverfahren", "Sonstiger Test"] as const;
const testGroupFields = [
  field("test_name", "Testbezeichnung", "select", testNames, undefined, undefined),
  field("test_name_other", "Sonstige Testbezeichnung", "text", [], "test_name", ["Sonstiger Test"]),
  field("test_date", "Datum (optional)", "date"),
  field("test_result", "Ergebnis", "text"),
  field("test_unit", "Einheit (falls zutreffend)", "text"),
];
const testOutput: PracticeDocumentationOutputVariantInput = {
  outputFormat: "prose",
  repeatableGroups: {
    __primary: {
      fieldTexts: {
        test_name: answerText("Durchgeführter Test: ", "test_name", "."),
        test_name_other: answerText("Testbezeichnung: ", "test_name_other", "."),
        test_date: answerText("Datum: ", "test_date", "."),
        test_result: answerText("Dokumentiertes Ergebnis: ", "test_result", "."),
        test_unit: answerText("Einheit: ", "test_unit", "."),
      },
    },
  },
};
blockInputs.push({
  key: "geriatric-tests",
  section: 3,
  input: {
    title: "Tatsächlich durchgeführte geriatrische Tests",
    blockType: "repeatable",
    required: false,
    additionalFields: testGroupFields.map((testField) => ({
      ...testField,
      required: testField.id === "test_name" || testField.id === "test_result",
    })),
    outputVariants: { patientenbrief: testOutput },
  },
});

blockInputs.push({
  key: "medical-assessment",
  section: 3,
  input: {
    title: "Ärztliche Gesamteinschätzung",
    text: "Ärztliche Gesamteinschätzung der funktionellen Selbstständigkeit und des Unterstützungsbedarfs",
    blockType: "text",
    required: false,
    outputVariants: {
      patientenbrief: {
        outputFormat: "prose",
        outputMode: "text",
        documentationSegments: [
          { kind: "text", text: "Ärztliche Gesamteinschätzung: " },
          { kind: "answerRef", fieldId: "__primary" },
        ],
      },
    },
  },
});

blockInputs.push({
  key: "recommendations",
  section: 3,
  input: configuredInput(
    "Konkrete Empfehlungen",
    "Sollen konkrete Empfehlungen dokumentiert werden?",
    "selection",
    yesNoUnclear,
    [
      field("recommendations", "Konkrete Empfehlungen", "multi_select", ["Hilfsmittelversorgung prüfen", "Hilfsmittelanpassung / Gebrauchstraining prüfen", "Physiotherapie prüfen", "Ergotherapie prüfen", "Sprach- / Schlucktherapie prüfen", "Wohnraumanpassung prüfen", "Weiterführende fachliche Abklärung", "Versorgungs- / Pflegeberatung anbieten", "Sonstige konkrete Empfehlung"], "__primary", ["ja"]),
      field("recommendations_other", "Sonstige konkrete Empfehlung", "textarea", [], "recommendations", ["Sonstige konkrete Empfehlung"]),
    ],
    {
      primary: { ja: null, nein: "Es wurden keine konkreten Empfehlungen dokumentiert.", unklar: "Ob konkrete Empfehlungen festgelegt wurden, ist unklar." },
      choices: {
        recommendations: Object.fromEntries(["Hilfsmittelversorgung prüfen", "Hilfsmittelanpassung / Gebrauchstraining prüfen", "Physiotherapie prüfen", "Ergotherapie prüfen", "Sprach- / Schlucktherapie prüfen", "Wohnraumanpassung prüfen", "Weiterführende fachliche Abklärung", "Versorgungs- / Pflegeberatung anbieten", "Sonstige konkrete Empfehlung"].map((value) => [value, value === "Sonstige konkrete Empfehlung" ? null : `Als ärztliche Empfehlung wurde benannt: ${value.toLowerCase()}.`])),
      },
      fields: { recommendations_other: "Weitere konkrete Empfehlung: " },
    },
  ),
});

export const FUNCTIONAL_SUPPORT_STANDARD_BLOCKS: readonly BlockInput[] = blockInputs;
export const FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS: readonly { areaKey: string; fieldId: string; label: string }[] = activityFields;

export function getFunctionalSupportStandardTemplateId(practiceId: string): string {
  return `standard_${FUNCTIONAL_SUPPORT_STANDARD_KEY}_${practiceId}`;
}

export function getFunctionalSupportStandardBlockId(practiceId: string, key: string): string {
  return `standard_${FUNCTIONAL_SUPPORT_STANDARD_KEY}_${practiceId}_${key.replace(/-/g, "_")}`;
}

export function isFunctionalSupportStandardTemplateName(name: string): boolean {
  return name === FUNCTIONAL_SUPPORT_STANDARD_NAME;
}

export function isFunctionalSupportStandardTemplateId(id: string, practiceId: string): boolean {
  return id === getFunctionalSupportStandardTemplateId(practiceId);
}

export function buildFunctionalSupportStandardDefinitions(practiceId: string) {
  const definitions = FUNCTIONAL_SUPPORT_STANDARD_BLOCKS.map(({ key, input }) => {
    const validation = validatePracticeDocumentationBlock(input);
    if (!validation.ok) {
      throw new Error(`Ungültige zentrale Standarddefinition „${key}“: ${validation.error}`);
    }
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    definition.block.id = getFunctionalSupportStandardBlockId(practiceId, key);
    return { key, input: validation.value, definition };
  });
  const definitionsByKey = new Map(definitions.map((entry) => [entry.key, entry.definition]));
  const supportDefinition = definitionsByKey.get("support");
  if (!supportDefinition) throw new Error("Der zentrale Unterstützungsbaustein fehlt.");
  const supportQuestionId = supportDefinition.questions[0]?.id;
  if (!supportQuestionId) throw new Error("Die Einstiegsfrage zum Unterstützungsbedarf fehlt.");

  const supportRules: ConditionalRule[] = [];
  const supportQuestionIds = supportDefinition.questions.map((question) => question.id);
  const nightSupportQuestionId = supportDefinition.questions.find((question) => question.id === "night_support")?.id;
  for (const targetId of supportQuestionIds) {
    const additionalCondition = targetId === "night_support_frequency" && nightSupportQuestionId
      ? { target: { kind: "question" as const, questionId: nightSupportQuestionId }, operator: "equals" as const, value: "ja" }
      : undefined;
    for (const { areaKey, fieldId } of activityFields) {
    const areaDefinition = definitionsByKey.get(areaKey);
    const areaGateQuestion = areaDefinition?.questions[0];
    const areaGateId = areaGateQuestion?.id;
    if (!areaGateId) throw new Error(`Der Einstiegsfrage des Bereichs ${areaKey} fehlt.`);
    const yesOption = areaGateQuestion.options?.find((option) =>
      typeof option !== "string" && option.label === "Ja",
    );
    const areaYesValue = typeof yesOption === "string" ? yesOption : yesOption?.value;
    if (!areaYesValue) throw new Error(`Der Ja-Antwortwert des Bereichs ${areaKey} fehlt.`);

      areaDefinition!.block.conditionalRules = (areaDefinition!.block.conditionalRules ?? []).map((rule) => {
        if (rule.action !== "showQuestion" || rule.targetId === areaGateId) return rule;
        const currentConditions = "mode" in rule.condition ? rule.condition.conditions : [rule.condition];
        return {
          ...rule,
          condition: {
            mode: "AND",
            conditions: [
              ...currentConditions,
              { target: { kind: "question", questionId: areaGateId }, operator: "equals", value: areaYesValue },
            ],
          },
        };
      });

      for (const code of supportRequiredCodes) {
        supportRules.push({
          action: "showQuestion",
          targetId,
          condition: {
            mode: "AND",
            conditions: [
              { target: { kind: "question", questionId: areaGateId }, operator: "equals", value: areaYesValue },
              { target: { kind: "question", questionId: fieldId }, operator: "equals", value: code },
              ...(additionalCondition ? [additionalCondition] : []),
            ],
          },
        });
      }
    }
  }
  supportDefinition.block.conditionalRules = supportRules;

  return definitions;
}

export function getFunctionalSupportStandardPlacements(practiceId: string): InternalBlockPlacement[] {
  return FUNCTIONAL_SUPPORT_STANDARD_BLOCKS.map(({ key, section }, order) => ({
    blockId: getFunctionalSupportStandardBlockId(practiceId, key),
    section,
    order,
  }));
}

export const FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS: PracticeDocumentationOutputVariantId[] = ["patientenbrief"];