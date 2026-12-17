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
import type { Condition, ConditionalRule } from "@/lib/questionnaire/conditionalLogic";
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
      ["mobility_sit", "Stabil sitzen"],
      ["mobility_transfer", "Aufstehen und Umsetzen, z. B. Bett oder Stuhl"],
      ["mobility_stand", "Stehen"],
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
      ["selfcare_toilet", "Toilette benutzen"],
      ["selfcare_continence", "Kontinenz und Ausscheidung versorgen"],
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

type ActivityDetail = {
  aids?: readonly string[];
  support: readonly string[];
  concrete?: readonly string[];
  difficulty?: readonly string[];
  difficultyHint?: string;
};

const walkingDifficulty = ["Begrenzte Gehstrecke", "Pausenbedarf", "Gangunsicherheit"];
const activityDetails: Record<(typeof areas)[number]["tasks"][number][0], ActivityDetail> = {
  mobility_bed_position: { aids: ["Pflegebett", "Bettaufrichter", "Haltegriff", "Lagerungshilfen"], support: ["Lagerungshilfe bereitstellen", "Beim Positionswechsel abstützen", "Umlagern"] },
  mobility_sit: { aids: ["Angepasste Sitzgelegenheit", "Rückenstütze", "Seitenstütze"], support: ["Sitzposition vorbereiten", "Sitzposition sichern", "Beim Aufrichten abstützen"] },
  mobility_transfer: { aids: ["Haltegriffe", "Armlehnen", "Aufstehhilfe", "Rutschbrett", "Patientenlifter"], support: ["Transferhilfe bereitstellen", "Zum Transfer anleiten", "Transfer sichern", "Beim Aufstehen abstützen", "Beim Umsetzen unterstützen"] },
  mobility_stand: { aids: ["Haltegriffe", "Stehhilfe", "Orthese", "Prothese"], support: ["Stehhilfe bereitstellen", "Stand sichern", "Im Stand abstützen"] },
  mobility_indoor: { aids: ["Abstützen an Möbeln oder Wänden", "Gehstock", "Unterarmgehstützen", "Rollator", "Rollstuhl", "Orthese", "Prothese"], support: ["Gehhilfe bereitstellen", "Sichernd begleiten", "Beim Gehen abstützen", "Rollstuhl schieben"], difficulty: walkingDifficulty, difficultyHint: "z. B. Gehstrecke in Metern" },
  mobility_stairs: { aids: ["Gehstock", "Unterarmgehstützen"], support: ["Gehhilfe bereitstellen", "Sichernd begleiten", "Beim Treppensteigen abstützen"], difficulty: ["Begrenzte Zahl bewältigbarer Stufen oder Etagen", "Pausenbedarf", "Unsicherheit auf der Treppe"], difficultyHint: "z. B. Anzahl bewältigbarer Stufen oder Etagen" },
  mobility_outdoor: { aids: ["Gehstock", "Unterarmgehstützen", "Rollator", "Manueller Rollstuhl", "Elektrorollstuhl", "Elektromobil", "Orthese", "Prothese"], support: ["Gehhilfe bereitstellen", "Sichernd begleiten", "Beim Gehen abstützen", "Rollstuhl schieben"], difficulty: [...walkingDifficulty, "Probleme auf unebenem Untergrund"], difficultyHint: "z. B. Gehstrecke in Metern" },
  selfcare_wash: { aids: ["Duschstuhl", "Badewannenlift", "Haltegriffe", "Waschhilfen"], support: ["Waschhilfen bereitstellen", "Zur Körperpflege anleiten", "Einstieg sichern oder unterstützen", "Bestimmte Körperregionen waschen", "Abtrocknen", "Bei der Mund- und Zahnpflege helfen"] },
  selfcare_dress: { aids: ["Strumpfanziehhilfe", "Langer Schuhlöffel", "Greifhilfe", "Spezielle Verschlusshilfen"], support: ["Kleidung oder Anziehhilfe bereitlegen", "Beim Ankleiden anleiten", "Oberkörper ankleiden", "Unterkörper ankleiden", "Bei Schuhen und Strümpfen helfen"] },
  selfcare_toilet: { aids: ["Toilettensitzerhöhung", "Haltegriffe", "Toilettenstuhl", "Toiletten-/Intimhygienehilfe"], support: ["Beim Hinsetzen helfen", "Beim Aufstehen helfen", "Kleidung richten", "Bei der Intimhygiene helfen"] },
  selfcare_continence: { aids: ["Vorlagen und Einlagen", "Inkontinenzhosen/Pants", "Urinal", "Dauerkatheter mit Urinbeutel", "Urostomaversorgung", "Enterostomaversorgung"], support: ["Versorgungsmaterial bereitstellen", "Beim Anlegen helfen", "Beim Wechseln helfen", "Entleeren", "Entsorgen", "Reinigen"] },
  selfcare_eat: { aids: ["Angepasstes Besteck", "Spezialgeschirr", "Antirutschunterlage"], support: ["Esshilfen bereitstellen", "Speisen zerkleinern", "Nahrung anreichen", "Bei der Nahrungsaufnahme unterstützen"] },
  selfcare_drink: { aids: ["Trinkbecher", "Trinkaufsatz", "Angepasste Trinkhilfe"], support: ["Getränk oder Trinkhilfe bereitstellen", "Eingießen", "An das Trinken erinnern", "Getränk anreichen"] },
  senses_grip: { aids: ["Greifhilfe", "Griffverdickung", "Öffnungshilfe", "Hand- oder Armschiene"], support: ["Greifhilfe bereitstellen", "Bei feinmotorischen Tätigkeiten helfen", "Gegenstände öffnen", "Beim Bedienen von Gegenständen helfen"] },
  senses_see: { aids: ["Brille", "Lupe", "Elektronische Sehhilfe", "Vorlesehilfe"], support: ["Sehhilfe bereitstellen", "Vorlesen", "Beim Erkennen oder Erfassen visueller Informationen helfen"] },
  senses_hear: { aids: ["Hörgerät", "Hörimplantat", "Technische Hörhilfe"], support: ["Deutlich sprechen", "Gesagtes wiederholen", "Schriftlich kommunizieren"] },
  cognition_orient: { aids: ["Orientierungshilfe", "Kalender", "Uhr", "Beschilderung"], support: ["Zeitliche Orientierung geben", "Bei der Wegfindung anleiten", "Begleiten"] },
  cognition_remember: { aids: ["Notizzettel", "Erinnerungsfunktion", "Kalender"], support: ["An Informationen oder Absprachen erinnern", "Informationen wiederholen"] },
  cognition_decide: { support: ["Beim Abwägen helfen", "Beim Entscheiden unterstützen", "Auf Risiken hinweisen", "Beim Vermeiden von Gefahren unterstützen"] },
  cognition_communicate: { aids: ["Bildkarten", "Kommunikationstafel", "Elektronische Kommunikationshilfe"], support: ["Kommunikationshilfe bereitstellen", "Vereinfachte Sprache verwenden", "Aufforderungen wiederholen", "Beim Ausdrücken von Bedürfnissen helfen"] },
  psychological_anxiety: { support: ["Beruhigenden Zuspruch geben", "Begleiten", "In Belastungssituationen unterstützen"] },
  psychological_motivation: { support: ["Erinnern", "Zur Tätigkeit auffordern", "Motivieren", "Tätigkeit gemeinsam durchführen"] },
  psychological_behavior: { support: ["Beruhigend unterstützen", "Orientierung geben", "Beaufsichtigen", "Bei nächtlicher Unruhe unterstützen"] },
  therapy_medicines: { aids: ["Medikamentendosierer", "Wochenbox", "Verblisterung", "Erinnerungsfunktion"], support: ["Medikamente stellen", "An die Einnahme erinnern", "Medikamente verabreichen", "Einnahme kontrollieren"] },
  therapy_measurements: { concrete: ["Blutdruckmessung", "Blutzuckermessung", "Injektionen", "Inhalationen", "Wundversorgung / Verbandswechsel"], support: ["Messung oder Behandlung vorbereiten", "Bei der Durchführung anleiten", "Messung oder Behandlung durchführen", "Durchführung kontrollieren"] },
  therapy_devices: { concrete: ["Sauerstoffversorgung", "Atemtherapiegerät", "Orthese", "Prothese", "Kompressionsversorgung"], support: ["Beim Anlegen helfen", "Beim Ablegen helfen", "Bei der Bedienung anleiten oder helfen", "Reinigen", "Wechseln"] },
  therapy_appointments: { support: ["Termine organisieren", "Zu Terminen begleiten", "Transport organisieren oder übernehmen"] },
  participation_routine: { aids: ["Kalender", "Tagesplan", "Erinnerungsfunktion"], support: ["Tagesablauf strukturieren", "An geplante Tätigkeiten erinnern"] },
  participation_sleep: { support: ["Beim Einhalten des Tages- und Nachtrhythmus helfen", "Beim Zubettgehen unterstützen", "Beim Aufstehen unterstützen"] },
  participation_social: { aids: ["Angepasste Beschäftigungsmöglichkeiten", "Kommunikationshilfe"], support: ["Zu Aktivitäten motivieren", "Bei der Kontaktaufnahme helfen", "Zu Aktivitäten begleiten"] },
  household_shop_cook: { aids: ["Einkaufstrolley", "Angepasste Küchenutensilien", "Öffnungshilfe"], support: ["Beim Einkaufen unterstützen", "Zutaten vorbereiten", "Beim Kochen anleiten oder helfen", "Einkauf oder Kochen übernehmen"] },
  household_clean_laundry: { aids: ["Ergonomische Haushaltshilfen"], support: ["Beim Reinigen helfen", "Bei der Wäscheversorgung helfen", "Körperlich belastende Haushaltsarbeiten übernehmen"] },
  household_transport: { aids: ["Orientierungshilfe", "Navigationshilfe"], support: ["Wege planen", "Auf Wegen begleiten", "Bei der Nutzung von Verkehrsmitteln helfen"] },
  household_admin: { aids: ["Lesehilfe", "Schreibhilfe", "Digitale Assistenzhilfe"], support: ["Beim Verstehen helfen", "Beim Ausfüllen helfen", "Angelegenheiten planen", "Organisatorische Angelegenheiten erledigen"] },
};

const continenceTypes = ["Harninkontinenz", "Stuhlinkontinenz", "Versorgung mit Urinkatheter", "Versorgung mit Harnstoma", "Versorgung mit Darmstoma"] as const;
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
    const detail = activityDetails[fieldId];
    const taskOptions = functionalOptions.filter(({ value }) => value !== "H" || detail.aids);
    const areaGateOptions = fieldId === "selfcare_continence" ? areaAnswers.slice(0, 2) : ["Ja"];
    activityFields.push({ areaKey: area.key, fieldId, label });
    if (fieldId === "selfcare_continence") {
      areaFields.push(field("continence_types", "Welche Kontinenz- oder Ausscheidungsversorgung liegt vor?", "multi_select", continenceTypes, "__primary", areaGateOptions));
      activityChoices.continence_types = Object.fromEntries(continenceTypes.map((value) => [value, `Kontinenz und Ausscheidung: ${value}.`]));
    }
    const taskField = field(fieldId, label, "select", [], "__primary", areaGateOptions);
    taskField.options = taskOptions;
    if (fieldId === "senses_see" || fieldId === "senses_hear") {
      taskField.helperText = "Eine gewöhnliche Brille oder ein Hörgerät allein gilt nicht als Einschränkung.";
    }
    areaFields.push(taskField);
    taskOutputs[fieldId] = Object.fromEntries(taskOptions.map(({ value: code }) => [
      code,
      code === "–" ? null : code === "S"
        ? `Die Tätigkeit „${label}“ gelingt selbstständig ohne relevante Einschränkung.`
        : code === "E"
          ? `Die Tätigkeit „${label}“ gelingt selbstständig, jedoch erschwert, verlangsamt oder unter Beschwerden.`
          : code === "H"
            ? `Die Tätigkeit „${label}“ gelingt selbstständig mithilfe eines Hilfsmittels.`
            : code === "A"
              ? `Bei der Tätigkeit „${label}“ ist nichtkörperliche personelle Unterstützung erforderlich.`
              : code === "T"
                ? `Bei der Tätigkeit „${label}“ ist teilweise körperliche Unterstützung erforderlich.`
                : code === "V"
                  ? `Die Tätigkeit „${label}“ wird weitgehend oder vollständig durch eine andere Person übernommen.`
                  : `Die Selbstständigkeit bei der Tätigkeit „${label}“ ist unklar oder nicht beurteilbar.`,
    ]));
    const addDetails = (suffix: string, question: string, choices: readonly string[], codes: readonly string[], prefix: string, detailsHint?: string) => {
      const id = `${fieldId}_${suffix}`;
      areaFields.push(field(id, `${label}: ${question}`, "multi_select", [...choices, "Sonstiges"], fieldId, [...codes]));
      activityChoices[id] = Object.fromEntries([...choices, "Sonstiges"].map((value) => [value, value === "Sonstiges" ? null : `${prefix} bei „${label}“: ${value}.`]));
      areaFields.push(field(`${id}_other`, `${label}: ${detailsHint ?? "Sonstiges konkretisieren"}`, "text", [], id, detailsHint ? [...choices, "Sonstiges"] : ["Sonstiges"]));
      activityFieldOutputs[`${id}_other`] = `${prefix} bei „${label}“, Ergänzung: `;
    };
    if (detail.aids) {
      addDetails("devices", "Welche Hilfsmittel oder Einrichtungen werden verwendet?", detail.aids, aidAndHelpCodes, "Hilfsmittel oder Einrichtung");
    }
    if (fieldId === "mobility_stairs") {
      const handrails = ["Einseitiger Handlauf", "Beidseitiger Handlauf"];
      areaFields.push(field("mobility_stairs_handrail", "Welcher Handlauf wird beim Treppensteigen genutzt?", "select", handrails, fieldId, [...aidAndHelpCodes]));
      activityChoices.mobility_stairs_handrail = Object.fromEntries(handrails.map((value) => [value, `Handlauf beim Treppensteigen: ${value}.`]));
    }
    if (detail.difficulty) {
      addDetails("difficulty", "Welche Schwierigkeiten treten auf?", detail.difficulty, ["E", ...aidAndHelpCodes], "Einschränkung", `Einschränkung konkretisieren (${detail.difficultyHint})`);
    }
    if (detail.concrete) {
      addDetails("tasks", "Welche Maßnahmen oder Geräte betrifft die Unterstützung?", detail.concrete, supportRequiredCodes, "Betroffene Maßnahme oder Gerät");
    }
    addDetails("help_actions", "Wobei und wie wird personell geholfen?", detail.support, supportRequiredCodes, "Personelle Hilfe");
    const frequencyId = `${fieldId}_help_frequency`;
    areaFields.push(field(frequencyId, `Wie häufig ist bei folgender Tätigkeit personelle Unterstützung erforderlich: ${label}?`, "select", helpFrequency, fieldId, [...supportRequiredCodes]));
    activityChoices[frequencyId] = Object.fromEntries(helpFrequency.map((frequency) => [frequency, `Die Unterstützung bei der Tätigkeit „${label}“ ist ${frequency.toLowerCase()} erforderlich.`]));
  }
  if (area.key === "mobility") {
    const alternatives = ["Treppenlift", "Aufzug"];
    areaFields.push(field("mobility_height_alternative", "Welche Alternativen werden zur Überwindung von Höhenunterschieden genutzt?", "multi_select", alternatives, "__primary", ["Ja"]));
    activityChoices.mobility_height_alternative = Object.fromEntries(alternatives.map((value) => [value, `Alternative zur Überwindung von Höhenunterschieden: ${value}.`]));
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
  const input = configuredInput(
    area.title,
    area.prompt,
    "selection",
    areaAnswers,
    areaFields,
    {
      primary: {
        Ja: null,
        "Nein – Gesamter Bereich uneingeschränkt": area.key === "self-care"
          ? "Für die übrige Körperpflege und Selbstversorgung wurden keine Einschränkungen angegeben. Die Ausscheidungsversorgung wird getrennt beurteilt."
          : `Für den Funktionsbereich ${area.title} wurden keine Einschränkungen angegeben.`,
        Unklar: `Die Selbstständigkeit im Funktionsbereich ${area.title} ist anhand der vorliegenden Angaben nicht beurteilbar.`,
      },
      choices: { ...taskOutputs, ...activityChoices },
      fields: activityFieldOutputs,
    },
  );
  if (area.key === "self-care") {
    input.helperText = "Kontinenz und Ausscheidungsversorgung werden unabhängig von Einschränkungen in der übrigen Selbstversorgung erfasst.";
  }
  blockInputs.push({ key: area.key, section: area.section, input });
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
];
blockInputs.push({
  key: "nutrition-continence",
  section: 3,
  input: configuredInput(
    "Ernährung und Schlucken",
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
export const FUNCTIONAL_SUPPORT_ADDED_ACTIVITY_IDS: ReadonlySet<string> = new Set(["mobility_sit", "mobility_stand", "selfcare_continence"]);

export function functionalSupportActivityHasAids(fieldId: string): boolean {
  return Object.hasOwn(activityDetails, fieldId) && Boolean(activityDetails[fieldId as keyof typeof activityDetails].aids);
}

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

export const FUNCTIONAL_SUPPORT_MAX_ADDITIONAL_FIELDS = 64;

export function buildFunctionalSupportStandardDefinitions(practiceId: string) {
  const definitions = FUNCTIONAL_SUPPORT_STANDARD_BLOCKS.map(({ key, input }) => {
    const validation = validatePracticeDocumentationBlock(input, FUNCTIONAL_SUPPORT_MAX_ADDITIONAL_FIELDS);
    if (!validation.ok) {
      throw new Error(`Ungültige zentrale Standarddefinition „${key}“: ${validation.error}`);
    }
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    definition.block.id = getFunctionalSupportStandardBlockId(practiceId, key);
    const rules = definition.block.conditionalRules ?? [];
    const localConditions = new Map<string, Condition[][]>();
    for (const rule of rules) {
      if (rule.action !== "showQuestion" || "mode" in rule.condition || rule.condition.target.kind !== "question") continue;
      const sourceId = rule.condition.target.questionId;
      const source = definition.questions.find(({ id }) => id === sourceId);
      const condition = { ...rule.condition, operator: source?.type === "multi_select" ? "contains" as const : rule.condition.operator };
      const parents = localConditions.get(sourceId) ?? [[]];
      const alternatives = localConditions.get(rule.targetId) ?? [];
      alternatives.push(...parents.map((parent) => [...parent, condition]));
      localConditions.set(rule.targetId, alternatives);
    }
    definition.block.conditionalRules = [...localConditions].flatMap(([targetId, alternatives]) =>
      alternatives.map((conditions): ConditionalRule => ({ action: "showQuestion", targetId, condition: conditions.length === 1 ? conditions[0]! : { mode: "AND", conditions } })),
    );
    return { key, input: validation.value, definition, localConditions };
  });
  const definitionsByKey = new Map(definitions.map((entry) => [entry.key, entry]));
  const support = definitionsByKey.get("support");
  if (!support) throw new Error("Der zentrale Unterstützungsbaustein fehlt.");
  const supportTriggers = activityFields.flatMap(({ areaKey, fieldId }) => {
    const activityConditions = definitionsByKey.get(areaKey)?.localConditions.get(fieldId);
    if (!activityConditions?.length) throw new Error(`Sichtbarkeitsregel für ${fieldId} fehlt.`);
    return activityConditions.flatMap((conditions) => supportRequiredCodes.map((code): Condition[] => [
      ...conditions, { target: { kind: "question", questionId: fieldId }, operator: "equals", value: code },
    ]));
  });
  support.definition.block.conditionalRules = support.definition.questions.flatMap(({ id: targetId }) =>
    (support.localConditions.get(targetId) ?? [[]]).flatMap((local) => supportTriggers.map((trigger): ConditionalRule => ({
      action: "showQuestion", targetId, condition: { mode: "AND", conditions: [...trigger, ...local] },
    }))),
  );
  return definitions.map(({ key, input, definition }) => ({ key, input, definition }));
}

export function getFunctionalSupportStandardPlacements(practiceId: string): InternalBlockPlacement[] {
  return FUNCTIONAL_SUPPORT_STANDARD_BLOCKS.map(({ key, section }, order) => ({
    blockId: getFunctionalSupportStandardBlockId(practiceId, key),
    section,
    order,
  }));
}

export const FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS: PracticeDocumentationOutputVariantId[] = ["patientenbrief"];