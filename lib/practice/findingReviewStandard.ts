import type {
  PracticeDocumentationBlockInput,
  PracticeDocumentationFieldOptionInput,
  PracticeDocumentationOutputVariantInput,
  PracticeDocumentationSegmentInput,
  PracticeDocumentationVariantOutputTextInput,
} from "@/lib/practice/documentationBlocks";

export const FINDING_REVIEW_STANDARD_NAME = "Befundbesprechung und weiteres Vorgehen";
export const FINDING_REVIEW_STANDARD_KEY = "finding-review";

export type FindingReviewStandardBlock = {
  key: string;
  section: 1 | 2 | 3;
  input: PracticeDocumentationBlockInput;
};

const outputText = (text: string): PracticeDocumentationVariantOutputTextInput => ({
  outputMode: "text",
  documentationText: text,
});

function answerText(
  prefix: string,
  fieldId: string,
  suffix = "",
): PracticeDocumentationVariantOutputTextInput {
  const documentationSegments: PracticeDocumentationSegmentInput[] = [
    { kind: "text", text: prefix },
    { kind: "answerRef", fieldId },
    ...(suffix ? [{ kind: "text" as const, text: suffix }] : []),
  ];
  return { outputMode: "text", documentationSegments };
}

function optionOutput(text: string): PracticeDocumentationVariantOutputTextInput {
  return outputText(text);
}

function noOutputVariant(input: PracticeDocumentationBlockInput): PracticeDocumentationOutputVariantInput {
  if (input.blockType === "repeatable") {
    return {
      repeatableGroups: {
        __primary: {
          inheritInstanceTexts: true,
          fieldTexts: Object.fromEntries(
            (input.additionalFields ?? []).flatMap((field) => field.id
              ? [[field.id, { outputMode: "none" as const }]]
              : []),
          ),
        },
      },
    };
  }

  const fieldTexts = Object.fromEntries(
    (input.additionalFields ?? []).flatMap((field) => field.id
      ? [[field.id, { outputMode: "none" as const }]]
      : []),
  );
  const optionTexts: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {};
  const addOptions = (fieldId: string, options: readonly PracticeDocumentationFieldOptionInput[]) => {
    optionTexts[fieldId] = Object.fromEntries(options.map(({ value }) => [
      value,
      { outputMode: "none" },
    ]));
  };

  if (input.blockType === "selection" || input.blockType === "list") {
    addOptions("__primary", (input.options ?? []).flatMap((option) => option.value
      ? [{ value: option.value, label: option.label }]
      : []));
  }
  for (const field of input.additionalFields ?? []) {
    if (field.type === "select" || field.type === "multi_select") {
      addOptions(field.id ?? "", field.options ?? []);
    } else if (field.type === "yes_no") {
      addOptions(field.id ?? "", [{ value: "ja", label: "Ja" }, { value: "nein", label: "Nein" }]);
    } else if (field.type === "checkbox") {
      addOptions(field.id ?? "", [{ value: "ja", label: "Ja" }]);
    }
  }

  return {
    outputMode: "none",
    ...(Object.keys(fieldTexts).length > 0 ? { fieldTexts } : {}),
    ...(Object.keys(optionTexts).length > 0 ? { optionTexts } : {}),
  };
}

function withVariants(
  input: PracticeDocumentationBlockInput,
  krankenblatt: PracticeDocumentationOutputVariantInput,
  patientenbrief: PracticeDocumentationOutputVariantInput,
  facharztbrief?: PracticeDocumentationOutputVariantInput,
): PracticeDocumentationBlockInput {
  return {
    ...input,
    outputVariants: {
      krankenblatt,
      patientenbrief,
      facharztbrief: facharztbrief ?? noOutputVariant(input),
    },
  };
}

function groupVariant(
  fieldTexts: Record<string, PracticeDocumentationVariantOutputTextInput>,
  optionTexts?: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>>,
): PracticeDocumentationOutputVariantInput {
  return {
    repeatableGroups: {
      __primary: {
        inheritInstanceTexts: true,
        fieldTexts,
        ...(optionTexts ? { optionTexts } : {}),
      },
    },
  };
}

const specialties: PracticeDocumentationFieldOptionInput[] = [
  { value: "kardiologie", label: "Kardiologie" },
  { value: "pneumologie", label: "Pneumologie" },
  { value: "gastroenterologie", label: "Gastroenterologie" },
  { value: "neurologie", label: "Neurologie" },
  { value: "orthopaedie", label: "Orthopädie" },
  { value: "urologie", label: "Urologie" },
  { value: "nephrologie", label: "Nephrologie" },
  { value: "endokrinologie", label: "Endokrinologie" },
  { value: "dermatologie", label: "Dermatologie" },
  { value: "hno", label: "HNO" },
  { value: "augenheilkunde", label: "Augenheilkunde" },
  { value: "gynaekologie", label: "Gynäkologie" },
  { value: "psychiatrie", label: "Psychiatrie" },
  { value: "rheumatologie", label: "Rheumatologie" },
  { value: "onkologie", label: "Onkologie" },
  { value: "weitere", label: "Weitere" },
];

const findingSources: PracticeDocumentationFieldOptionInput[] = [
  { value: "facharztbericht", label: "Facharztbericht" },
  { value: "krankenhausbericht", label: "Krankenhausbericht" },
  { value: "labor", label: "Labor" },
  { value: "bildgebung", label: "Bildgebung" },
  { value: "funktionsdiagnostik", label: "Funktionsdiagnostik" },
  { value: "sonstiger_befund", label: "Sonstiger Befund" },
];

const findingSourcePatientOutputs: Record<string, string> = {
  facharztbericht: "Wir haben den Facharztbericht besprochen.",
  krankenhausbericht: "Wir haben den Krankenhausbericht besprochen.",
  labor: "Wir haben den Laborbefund besprochen.",
  bildgebung: "Wir haben den Befund der Bildgebung besprochen.",
  funktionsdiagnostik: "Wir haben den Befund der Funktionsdiagnostik besprochen.",
  sonstiger_befund: "Wir haben den sonstigen Befund besprochen.",
};

const assessments: PracticeDocumentationFieldOptionInput[] = [
  { value: "unauffaellig", label: "Unauffälliger Befund" },
  { value: "verdacht_ausgeschlossen", label: "Verdachtsdiagnose ausgeschlossen" },
  { value: "bekannt_unveraendert", label: "Bekannte Erkrankung unverändert" },
  { value: "verbesserung", label: "Verbesserung" },
  { value: "verschlechterung", label: "Verschlechterung" },
  { value: "neue_diagnose", label: "Neue Diagnose" },
  { value: "weiterer_abklaerungsbedarf", label: "Weiterer Abklärungsbedarf" },
];

const findingAssessmentOutputs = {
  unauffaellig: "Der Befund ist unauffällig.",
  verdacht_ausgeschlossen: "Der zuvor geäußerte Verdacht hat sich nicht bestätigt.",
  bekannt_unveraendert: "Die bekannte Erkrankung ist unverändert.",
  verbesserung: "Der Befund hat sich verbessert.",
  verschlechterung: "Der Befund hat sich verschlechtert.",
  neue_diagnose: "Eine neue Diagnose wurde ärztlich eingeordnet.",
  weiterer_abklaerungsbedarf: "Der Befund muss weiter abgeklärt werden.",
};

const findingBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Befundgrundlage und ärztliche Einordnung",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "source_type", label: "Befundart", type: "select", required: true, options: findingSources },
    {
      id: "specialty",
      label: "Fachrichtung",
      type: "select",
      required: false,
      showForFieldId: "source_type",
      showForOptionValues: ["facharztbericht", "krankenhausbericht"],
      options: specialties,
    },
    {
      id: "specialty_other",
      label: "Weitere Fachrichtung",
      type: "text",
      required: false,
      showForFieldId: "specialty",
      showForOptionValues: ["weitere"],
    },
    { id: "assessment", label: "Ärztliche Einordnung", type: "select", required: false, options: assessments },
  ],
}, groupVariant(
  {
    source_type: answerText("Befundgrundlage: ", "source_type", "."),
    specialty: answerText("Fachrichtung: ", "specialty", "."),
    specialty_other: answerText("Weitere Fachrichtung: ", "specialty_other", "."),
  },
  {
    assessment: Object.fromEntries(assessments.map(({ value }) => [
      value,
      optionOutput(`Ärztliche Einordnung: ${findingAssessmentOutputs[value as keyof typeof findingAssessmentOutputs]}`),
    ])),
  },
), groupVariant(
  {
    specialty: answerText("Der Bericht stammt aus dem Fachgebiet ", "specialty", "."),
    specialty_other: answerText("Das weitere Fachgebiet ist ", "specialty_other", "."),
  },
  {
    source_type: Object.fromEntries(findingSources.map(({ value }) => [
      value,
      optionOutput(findingSourcePatientOutputs[value]),
    ])),
    assessment: Object.fromEntries(assessments.map(({ value }) => [
      value,
      optionOutput(findingAssessmentOutputs[value as keyof typeof findingAssessmentOutputs]),
    ])),
  },
));

const symptoms: PracticeDocumentationFieldOptionInput[] = [
  { value: "beschwerdefrei", label: "Beschwerdefrei" },
  { value: "gebessert", label: "Beschwerden gebessert" },
  { value: "unveraendert", label: "Beschwerden unverändert" },
  { value: "zunehmend", label: "Beschwerden zunehmend" },
  { value: "neu", label: "Neue Beschwerden" },
];

const symptomOutputs: Record<string, string> = {
  beschwerdefrei: "Sie berichten, beschwerdefrei zu sein.",
  gebessert: "Die Beschwerden haben sich gebessert.",
  unveraendert: "Die Beschwerden sind unverändert.",
  zunehmend: "Die Beschwerden haben zugenommen.",
  neu: "Es sind neue Beschwerden aufgetreten.",
};

const patientViewBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Aktuelle Beschwerden",
  blockType: "selection",
  options: symptoms.map(({ value, label }) => ({ value, label, documentationText: label })),
}, {
  optionTexts: { __primary: Object.fromEntries(symptoms.map(({ value }) => [value, optionOutput(symptomOutputs[value])])) },
}, {
  optionTexts: { __primary: Object.fromEntries(symptoms.map(({ value }) => [value, optionOutput(symptomOutputs[value])])) },
});

const functionalLimitations: PracticeDocumentationFieldOptionInput[] = [
  { value: "belastbarkeit", label: "Belastbarkeit eingeschränkt" },
  { value: "mobilitaet", label: "Mobilität eingeschränkt" },
  { value: "alltag", label: "Alltagsaktivitäten erschwert" },
  { value: "teilhabe", label: "Berufliche oder soziale Teilhabe eingeschränkt" },
  { value: "sonstige", label: "Sonstige funktionelle Einschränkung" },
];

const functionalLimitationOutputs: Record<string, { record: string; patient: string }> = {
  belastbarkeit: {
    record: "Funktionelle Einschränkung: Belastbarkeit eingeschränkt.",
    patient: "Sie berichten über eine eingeschränkte Belastbarkeit.",
  },
  mobilitaet: {
    record: "Funktionelle Einschränkung: Mobilität eingeschränkt.",
    patient: "Sie berichten über eine eingeschränkte Mobilität.",
  },
  alltag: {
    record: "Funktionelle Einschränkung: Alltagsaktivitäten erschwert.",
    patient: "Sie berichten, dass Ihnen Alltagsaktivitäten erschwert sind.",
  },
  teilhabe: {
    record: "Funktionelle Einschränkung: berufliche oder soziale Teilhabe eingeschränkt.",
    patient: "Sie berichten über Einschränkungen bei der beruflichen oder sozialen Teilhabe.",
  },
  sonstige: {
    record: "Weitere funktionelle Einschränkung:",
    patient: "Als weitere funktionelle Einschränkung wurde festgehalten:",
  },
};

const functionalRecordOptionOutputs = Object.fromEntries(functionalLimitations.map(({ value }) => [
  value,
  optionOutput(functionalLimitationOutputs[value].record),
]));
const functionalPatientOptionOutputs = Object.fromEntries(functionalLimitations.map(({ value }) => [
  value,
  optionOutput(functionalLimitationOutputs[value].patient),
]));
functionalRecordOptionOutputs.sonstige = { outputMode: "none" };
functionalPatientOptionOutputs.sonstige = { outputMode: "none" };

const functionalLimitationsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Funktionelle Einschränkungen (falls vorhanden)",
  blockType: "list",
  options: functionalLimitations.map(({ value, label }) => ({ value, label, documentationText: label })),
  additionalFields: [{
    id: "functional_limitation_other",
    label: "Weitere funktionelle Einschränkung",
    type: "text",
    required: true,
    maxLength: 240,
    showForOptionValues: ["sonstige"],
  }],
}, {
  optionTexts: { __primary: functionalRecordOptionOutputs },
  fieldTexts: {
    functional_limitation_other: answerText("Weitere funktionelle Einschränkung: ", "functional_limitation_other", "."),
  },
}, {
  optionTexts: { __primary: functionalPatientOptionOutputs },
  fieldTexts: {
    functional_limitation_other: answerText("Als weitere funktionelle Einschränkung wurde festgehalten: ", "functional_limitation_other", "."),
  },
});

const patientConcernsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Sorgen, Unsicherheiten und offene Fragen",
  blockType: "text",
  text: "Sorgen, Unsicherheiten oder offene Fragen (falls angesprochen)",
}, {
  documentationSegments: [
    { kind: "text", text: "Patientenseitige Sorgen, Unsicherheiten oder offene Fragen: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
}, {
  documentationSegments: [
    { kind: "text", text: "Sie haben folgende Sorgen oder Fragen angesprochen: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
});

const counselingTopics: PracticeDocumentationFieldOptionInput[] = [
  { value: "befundbedeutung", label: "Bedeutung des Befundes" },
  { value: "krankheitsbild", label: "Krankheitsbild" },
  { value: "prognose", label: "Prognose" },
  { value: "gesundheitliche_risiken", label: "Gesundheitliche Risiken" },
  { value: "behandlungsmoeglichkeiten", label: "Behandlungsmöglichkeiten" },
  { value: "folgen_ohne_behandlung", label: "Folgen bei Nichtbehandlung" },
];

const counselingPatientOutputs: Record<string, string> = {
  befundbedeutung: "Wir haben die Bedeutung des Befundes besprochen.",
  krankheitsbild: "Wir haben das Krankheitsbild besprochen.",
  prognose: "Wir haben die mögliche Prognose besprochen.",
  gesundheitliche_risiken: "Wir haben die gesundheitlichen Risiken besprochen.",
  behandlungsmoeglichkeiten: "Wir haben die Behandlungsmöglichkeiten besprochen.",
  folgen_ohne_behandlung: "Wir haben die möglichen Folgen einer Nichtbehandlung besprochen.",
};

const counselingBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Tatsächlich besprochene Beratungsthemen",
  blockType: "list",
  options: counselingTopics.map(({ value, label }) => ({ value, label, documentationText: label })),
}, {
  optionTexts: { __primary: Object.fromEntries(counselingTopics.map(({ value, label }) => [
    value,
    optionOutput(`Besprochen: ${label}.`),
  ])) },
}, {
  optionTexts: { __primary: Object.fromEntries(counselingTopics.map(({ value }) => [
    value,
    optionOutput(counselingPatientOutputs[value]),
  ])) },
});

const understandingOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "verstanden", label: "Verständnis bestätigt" },
  { value: "weitere_erklaerung", label: "Weiterer Erklärungsbedarf" },
];

const understandingBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Verständnis und weiterer Erklärungsbedarf",
  blockType: "selection",
  options: understandingOptions.map(({ value, label }) => ({ value, label, documentationText: label })),
  additionalFields: [{
    id: "further_explanation",
    label: "Was soll weiter erklärt werden?",
    type: "textarea",
    required: false,
    maxLength: 1000,
    showForOptionValues: ["weitere_erklaerung"],
  }],
}, {
  optionTexts: {
    __primary: {
      verstanden: optionOutput("Verständnis des besprochenen Inhalts wurde bestätigt."),
      weitere_erklaerung: optionOutput("Weiterer Erklärungsbedarf wurde festgehalten."),
    },
  },
  fieldTexts: { further_explanation: answerText("Weiter zu erklären: ", "further_explanation") },
}, {
  optionTexts: {
    __primary: {
      verstanden: optionOutput("Sie haben bestätigt, dass Sie die besprochenen Inhalte verstanden haben."),
      weitere_erklaerung: optionOutput("Sie haben weiteren Erklärungsbedarf angesprochen."),
    },
  },
  fieldTexts: { further_explanation: answerText("Noch offen ist: ", "further_explanation") },
});

const measureTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "labor", label: "Labordiagnostik" },
  { value: "bildgebung", label: "Bildgebung" },
  { value: "facharzt", label: "Fachärztliche Abklärung oder Weiterbehandlung" },
  { value: "medikament", label: "Medikamentöse Therapie" },
  { value: "heilmittel", label: "Heilmittel" },
  { value: "rehabilitation", label: "Rehabilitation" },
  { value: "lebensstil", label: "Lebensstiländerung" },
  { value: "unterstuetzung", label: "Unterstützendes Angebot" },
  { value: "sonstiges", label: "Sonstige Maßnahme" },
];

const decisionOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "einverstanden", label: "Einverstanden" },
  { value: "teilweise", label: "Teilweise einverstanden" },
  { value: "unentschlossen", label: "Unentschlossen" },
  { value: "bedenkzeit", label: "Bedenkzeit gewünscht" },
  { value: "abgelehnt", label: "Abgelehnt" },
];

const implementationOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "vereinbart", label: "Vereinbart" },
  { value: "heute_veranlasst", label: "Heute veranlasst" },
  { value: "bereits_erfolgt", label: "Bereits erfolgt" },
  { value: "ausstehend", label: "Noch ausstehend" },
];

const responsibilityOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "patient", label: "Patientin / Patient" },
  { value: "hausarztpraxis", label: "Hausarztpraxis" },
  { value: "facharzt", label: "Facharztpraxis" },
  { value: "gemeinsam", label: "Gemeinsam" },
];

const timeframeOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "sofort", label: "Sofort" },
  { value: "eine_woche", label: "Innerhalb einer Woche" },
  { value: "zwei_wochen", label: "Innerhalb von zwei Wochen" },
  { value: "vier_wochen", label: "Innerhalb von vier Wochen" },
  { value: "drei_monate", label: "Innerhalb von drei Monaten" },
  { value: "sechs_monate", label: "Innerhalb von sechs Monaten" },
  { value: "individuell", label: "Individuell" },
];

const medicationChanges: PracticeDocumentationFieldOptionInput[] = [
  { value: "unveraendert", label: "Unverändert" },
  { value: "neueinstellung", label: "Neueinstellung" },
  { value: "dosisanpassung", label: "Dosisanpassung" },
  { value: "umstellung", label: "Umstellung" },
  { value: "absetzen", label: "Absetzen" },
  { value: "einnahme_besprochen", label: "Einnahme besprochen" },
];

const lifestyleGoals: PracticeDocumentationFieldOptionInput[] = [
  { value: "rauchstopp", label: "Rauchstopp" },
  { value: "ernaehrung", label: "Ernährung" },
  { value: "bewegung", label: "Bewegung" },
  { value: "gewichtsreduktion", label: "Gewichtsreduktion" },
  { value: "alkoholreduktion", label: "Alkoholreduktion" },
];

const supportTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "diga", label: "DiGA" },
  { value: "ernaehrungsberatung", label: "Ernährungsberatung" },
  { value: "rehasport", label: "Rehasport" },
  { value: "praeventionskurs", label: "Präventionskurs" },
  { value: "selbsthilfe", label: "Selbsthilfe" },
  { value: "sozialberatung", label: "Sozialberatung" },
];

const barriers: PracticeDocumentationFieldOptionInput[] = [
  { value: "organisatorisch", label: "Organisatorisch" },
  { value: "zeitlich", label: "Zeitlich" },
  { value: "finanziell", label: "Finanziell" },
  { value: "sprachlich", label: "Sprachlich" },
  { value: "persoenliche_bedenken", label: "Persönliche Bedenken" },
  { value: "sonstige_hindernisse", label: "Sonstige Hindernisse" },
];

const refusalTopics: PracticeDocumentationFieldOptionInput[] = [
  { value: "nutzen_risiken", label: "Nutzen und Risiken der Maßnahme besprochen" },
  { value: "folgen_ablehnung", label: "Mögliche Folgen der Ablehnung besprochen" },
  { value: "alternativen", label: "Alternativen besprochen" },
  { value: "alternatives_vorgehen", label: "Alternatives Vorgehen vereinbart" },
];

const measureFields = [
  { id: "measure_type", label: "Maßnahmenart", type: "select", required: true, options: measureTypes },
  {
    id: "specialty",
    label: "Fachrichtung",
    type: "select",
    required: true,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt"],
    options: specialties,
  },
  {
    id: "specialty_other",
    label: "Weitere Fachrichtung",
    type: "text",
    required: true,
    showForFieldId: "specialty",
    showForOptionValues: ["weitere"],
  },
  {
    id: "specialist_visit_type",
    label: "Art der Vorstellung",
    type: "select",
    required: true,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt"],
    options: [
      { value: "erstabklaerung", label: "Erstabklärung" },
      { value: "weiterbehandlung", label: "Weiterbehandlung" },
      { value: "verlaufskontrolle", label: "Verlaufskontrolle" },
    ],
  },
  {
    id: "specialist_urgency",
    label: "Dringlichkeit",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt"],
    options: [
      { value: "regulaer", label: "Regulär" },
      { value: "zeitnah", label: "Zeitnah" },
      { value: "dringlich", label: "Dringlich" },
    ],
  },
  {
    id: "medication_change",
    label: "Medikamentöse Konsequenz",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["medikament"],
    options: medicationChanges,
  },
  {
    id: "lifestyle_goals",
    label: "Besprochene Lebensstiländerung",
    type: "multi_select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["lebensstil"],
    options: lifestyleGoals,
  },
  {
    id: "readiness",
    label: "Veränderungsbereitschaft",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["lebensstil"],
    options: [
      { value: "bereit", label: "Bereit" },
      { value: "unsicher", label: "Unsicher" },
      { value: "derzeit_nicht_bereit", label: "Derzeit nicht bereit" },
    ],
  },
  {
    id: "support_type",
    label: "Unterstützendes Angebot",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["unterstuetzung"],
    options: supportTypes,
  },
  {
    id: "other_measure",
    label: "Sonstige Maßnahme (nur falls keine Auswahl passt)",
    type: "textarea",
    required: false,
    maxLength: 300,
    showForFieldId: "measure_type",
    showForOptionValues: ["sonstiges"],
  },
  { id: "recommended", label: "Ärztlich empfohlen", type: "checkbox", required: false },
  { id: "patient_decision", label: "Patientenentscheidung", type: "select", required: false, options: decisionOptions },
  {
    id: "barriers",
    label: "Umsetzungshindernisse",
    type: "multi_select",
    required: false,
    options: barriers,
  },
  {
    id: "implementation_status",
    label: "Umsetzungsstatus",
    type: "select",
    required: false,
    showForFieldId: "patient_decision",
    showForOptionValues: ["einverstanden", "teilweise"],
    options: implementationOptions,
  },
  {
    id: "responsible_party",
    label: "Zuständigkeit",
    type: "select",
    required: false,
    showForFieldId: "patient_decision",
    showForOptionValues: ["einverstanden", "teilweise"],
    options: responsibilityOptions,
  },
  {
    id: "timeframe",
    label: "Zeitrahmen",
    type: "select",
    required: false,
    showForFieldId: "patient_decision",
    showForOptionValues: ["einverstanden", "teilweise"],
    options: timeframeOptions,
  },
  {
    id: "individual_timeframe",
    label: "Individueller Zeitrahmen",
    type: "text",
    required: false,
    maxLength: 240,
    showForFieldId: "timeframe",
    showForOptionValues: ["individuell"],
  },
  {
    id: "refusal_topics",
    label: "Tatsächlich besprochene Aspekte bei Ablehnung",
    type: "multi_select",
    required: false,
    showForFieldId: "patient_decision",
    showForOptionValues: ["abgelehnt"],
    options: refusalTopics,
  },
  {
    id: "refusal_details",
    label: "Individuelle Ergänzung zur tatsächlich erfolgten Aufklärung (falls erforderlich)",
    type: "textarea",
    required: false,
    maxLength: 400,
    showForFieldId: "patient_decision",
    showForOptionValues: ["abgelehnt"],
  },
] satisfies PracticeDocumentationBlockInput["additionalFields"];

function optionSentenceMap(options: readonly PracticeDocumentationFieldOptionInput[], phrases: Record<string, string>) {
  return Object.fromEntries(options.map(({ value }) => [value, optionOutput(phrases[value] ?? value)]));
}

function measureGroupVariant(kind: "krankenblatt" | "patientenbrief") {
  const fieldTexts: Record<string, PracticeDocumentationVariantOutputTextInput> = {};
  const optionTexts: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {};
  const noOutput = { outputMode: "none" as const };

  if (kind === "krankenblatt") {
    fieldTexts.measure_type = answerText("Maßnahme: ", "measure_type", ".");
    fieldTexts.recommended = outputText("Ärztlich empfohlen.");
    fieldTexts.specialty = answerText("Fachrichtung: ", "specialty", ".");
    fieldTexts.specialty_other = answerText("Weitere Fachrichtung: ", "specialty_other", ".");
    fieldTexts.specialist_visit_type = answerText("Art der Vorstellung: ", "specialist_visit_type", ".");
    fieldTexts.specialist_urgency = answerText("Dringlichkeit: ", "specialist_urgency", ".");
    fieldTexts.medication_change = answerText("Medikamentöse Konsequenz: ", "medication_change", ".");
    fieldTexts.refusal_details = answerText("Bei Ablehnung tatsächlich besprochen: ", "refusal_details");
    fieldTexts.individual_timeframe = answerText("Individueller Zeitrahmen: ", "individual_timeframe", ".");
    fieldTexts.other_measure = answerText("Sonstige Maßnahme: ", "other_measure", ".");
  } else {
    optionTexts.measure_type = optionSentenceMap(measureTypes, {
        labor: "Als nächster Schritt wurde eine Labordiagnostik besprochen.",
        bildgebung: "Als nächster Schritt wurde eine Bildgebung besprochen.",
        facharzt: "Als nächster Schritt wurde eine fachärztliche Vorstellung besprochen.",
        medikament: "Als nächster Schritt wurde eine medikamentöse Therapie besprochen.",
        heilmittel: "Als nächster Schritt wurde eine Heilmittelbehandlung besprochen.",
        rehabilitation: "Als nächster Schritt wurde eine Rehabilitation besprochen.",
        lebensstil: "Als nächster Schritt wurde eine Änderung des Lebensstils besprochen.",
        unterstuetzung: "Als nächster Schritt wurde ein unterstützendes Angebot besprochen.",
        sonstiges: "Als nächster Schritt wurde eine weitere Maßnahme besprochen.",
    });
      fieldTexts.recommended = outputText("Diese Maßnahme wurde ärztlich empfohlen.");
      fieldTexts.specialty = answerText("Die Maßnahme betrifft das Fachgebiet ", "specialty", ".");
      fieldTexts.specialty_other = answerText("Die weitere Fachrichtung ist ", "specialty_other", ".");
      fieldTexts.specialist_visit_type = answerText(
        "Besprochen wurde eine fachärztliche ",
        "specialist_visit_type",
        ".",
      );
      fieldTexts.other_measure = answerText("Als weitere Maßnahme wurde besprochen: ", "other_measure", ".");
      fieldTexts.refusal_details = answerText(
        "Bei der Ablehnung wurden folgende Informationen tatsächlich besprochen: ",
        "refusal_details",
      );
      fieldTexts.individual_timeframe = answerText(
        "Als individueller Zeitrahmen wurde ",
        "individual_timeframe",
        " festgehalten.",
      );
    optionTexts.specialist_urgency = optionSentenceMap([
        { value: "regulaer", label: "Regulär" },
        { value: "zeitnah", label: "Zeitnah" },
        { value: "dringlich", label: "Dringlich" },
      ], {
        regulaer: "Die Dringlichkeit wurde als regulär eingestuft.",
        zeitnah: "Die Dringlichkeit wurde als zeitnah eingestuft.",
        dringlich: "Die Dringlichkeit wurde als dringlich eingestuft.",
    });
    optionTexts.medication_change = optionSentenceMap(medicationChanges, {
        unveraendert: "Besprochen wurde, die medikamentöse Therapie unverändert fortzuführen.",
        neueinstellung: "Besprochen wurde eine Neueinstellung der medikamentösen Therapie.",
        dosisanpassung: "Besprochen wurde eine Anpassung der Medikamentendosis.",
        umstellung: "Besprochen wurde eine Umstellung der medikamentösen Therapie.",
        absetzen: "Besprochen wurde das Absetzen des Medikaments.",
        einnahme_besprochen: "Die Einnahme wurde besprochen.",
    });
    optionTexts.lifestyle_goals = optionSentenceMap(lifestyleGoals, {
        rauchstopp: "Als Lebensstiländerung wurde ein Rauchstopp besprochen.",
        ernaehrung: "Als Lebensstiländerung wurde eine Ernährungsumstellung besprochen.",
        bewegung: "Als Lebensstiländerung wurde mehr Bewegung besprochen.",
        gewichtsreduktion: "Als Lebensstiländerung wurde eine Gewichtsreduktion besprochen.",
        alkoholreduktion: "Als Lebensstiländerung wurde eine Alkoholreduktion besprochen.",
    });
    optionTexts.support_type = optionSentenceMap(supportTypes, {
        diga: "Als unterstützendes Angebot wurde eine DiGA besprochen.",
        ernaehrungsberatung: "Als unterstützendes Angebot wurde eine Ernährungsberatung besprochen.",
        rehasport: "Als unterstützendes Angebot wurde Rehasport besprochen.",
        praeventionskurs: "Als unterstützendes Angebot wurde ein Präventionskurs besprochen.",
        selbsthilfe: "Als unterstützendes Angebot wurde eine Selbsthilfegruppe besprochen.",
        sozialberatung: "Als unterstützendes Angebot wurde eine Sozialberatung besprochen.",
    });
    optionTexts.readiness = optionSentenceMap([
        { value: "bereit", label: "Bereit" },
        { value: "unsicher", label: "Unsicher" },
        { value: "derzeit_nicht_bereit", label: "Derzeit nicht bereit" },
    ], {
        bereit: "Sie sind bereit, diese Veränderung umzusetzen.",
        unsicher: "Sie sind bei dieser Veränderung noch unsicher.",
        derzeit_nicht_bereit: "Sie sind derzeit nicht bereit, diese Veränderung umzusetzen.",
    });
  }

  optionTexts.patient_decision = optionSentenceMap(decisionOptions, kind === "patientenbrief"
      ? {
          einverstanden: "Sie haben der Maßnahme zugestimmt.",
          teilweise: "Sie haben der Maßnahme teilweise zugestimmt.",
          unentschlossen: "Sie sind hinsichtlich der Maßnahme noch unentschlossen.",
          bedenkzeit: "Sie möchten sich bezüglich der Maßnahme Bedenkzeit nehmen.",
          abgelehnt: "Sie haben die Maßnahme abgelehnt.",
        }
      : {
          einverstanden: "Patientenentscheidung: einverstanden.",
          teilweise: "Patientenentscheidung: teilweise einverstanden.",
          unentschlossen: "Patientenentscheidung: unentschlossen.",
          bedenkzeit: "Patientenentscheidung: Bedenkzeit gewünscht.",
          abgelehnt: "Patientenentscheidung: abgelehnt.",
  });
  optionTexts.refusal_topics = optionSentenceMap(refusalTopics, kind === "patientenbrief"
      ? {
          nutzen_risiken: "Wir haben Nutzen und Risiken der Maßnahme besprochen.",
          folgen_ablehnung: "Wir haben mögliche Folgen einer Ablehnung besprochen.",
          alternativen: "Wir haben mögliche Alternativen besprochen.",
          alternatives_vorgehen: "Ein alternatives Vorgehen wurde vereinbart.",
        }
      : {
          nutzen_risiken: "Nutzen und Risiken der Maßnahme wurden tatsächlich besprochen.",
          folgen_ablehnung: "Mögliche Folgen der Ablehnung wurden tatsächlich besprochen.",
          alternativen: "Alternativen wurden tatsächlich besprochen.",
          alternatives_vorgehen: "Ein alternatives Vorgehen wurde vereinbart.",
  });
  optionTexts.implementation_status = optionSentenceMap(implementationOptions, {
        vereinbart: kind === "patientenbrief" ? "Die Umsetzung wurde vereinbart." : "Umsetzung: vereinbart.",
        heute_veranlasst: kind === "patientenbrief" ? "Die Maßnahme wurde heute veranlasst." : "Umsetzung: heute veranlasst.",
        bereits_erfolgt: kind === "patientenbrief" ? "Die Maßnahme wurde bereits durchgeführt." : "Umsetzung: bereits erfolgt.",
        ausstehend: kind === "patientenbrief" ? "Die Umsetzung steht noch aus." : "Umsetzung: noch ausstehend.",
  });
  optionTexts.responsible_party = optionSentenceMap(responsibilityOptions, {
        patient: kind === "patientenbrief" ? "Sie sind für diesen Schritt zuständig." : "Zuständigkeit: Patientin / Patient.",
        hausarztpraxis: kind === "patientenbrief" ? "Für diesen Schritt ist die Hausarztpraxis zuständig." : "Zuständigkeit: Hausarztpraxis.",
        facharzt: kind === "patientenbrief" ? "Für diesen Schritt ist die Facharztpraxis zuständig." : "Zuständigkeit: Facharztpraxis.",
        gemeinsam: kind === "patientenbrief" ? "Sie und die Praxis sind gemeinsam für diesen Schritt zuständig." : "Zuständigkeit: gemeinsam.",
  });
  optionTexts.timeframe = optionSentenceMap(timeframeOptions, {
        sofort: kind === "patientenbrief" ? "Als Zeitrahmen wurde eine sofortige Umsetzung besprochen." : "Zeitrahmen: sofort.",
        eine_woche: kind === "patientenbrief" ? "Als Zeitrahmen wurde die Umsetzung innerhalb einer Woche besprochen." : "Zeitrahmen: innerhalb einer Woche.",
        zwei_wochen: kind === "patientenbrief" ? "Als Zeitrahmen wurde die Umsetzung innerhalb von zwei Wochen besprochen." : "Zeitrahmen: innerhalb von zwei Wochen.",
        vier_wochen: kind === "patientenbrief" ? "Als Zeitrahmen wurde die Umsetzung innerhalb von vier Wochen besprochen." : "Zeitrahmen: innerhalb von vier Wochen.",
        drei_monate: kind === "patientenbrief" ? "Als Zeitrahmen wurde die Umsetzung innerhalb von drei Monaten besprochen." : "Zeitrahmen: innerhalb von drei Monaten.",
        sechs_monate: kind === "patientenbrief" ? "Als Zeitrahmen wurde die Umsetzung innerhalb von sechs Monaten besprochen." : "Zeitrahmen: innerhalb von sechs Monaten.",
        individuell: kind === "patientenbrief" ? "Als Zeitrahmen wurde ein individueller Zeitraum besprochen." : "Zeitrahmen: individuell festgelegt.",
  });
  if (kind === "patientenbrief") {
    optionTexts.timeframe.individuell = { outputMode: "none" };
  } else {
    optionTexts.timeframe.individuell = noOutput;
  }
  optionTexts.barriers = optionSentenceMap(barriers, {
        organisatorisch: kind === "patientenbrief" ? "Als Hindernis wurden organisatorische Gründe genannt." : "Hindernis: organisatorisch.",
        zeitlich: kind === "patientenbrief" ? "Als Hindernis wurden zeitliche Gründe genannt." : "Hindernis: zeitlich.",
        finanziell: kind === "patientenbrief" ? "Als Hindernis wurden finanzielle Gründe genannt." : "Hindernis: finanziell.",
        sprachlich: kind === "patientenbrief" ? "Als Hindernis wurden sprachliche Gründe genannt." : "Hindernis: sprachlich.",
        persoenliche_bedenken: kind === "patientenbrief" ? "Als Hindernis wurden persönliche Bedenken genannt." : "Hindernis: persönliche Bedenken.",
        sonstige_hindernisse: kind === "patientenbrief" ? "Als Hindernis wurden sonstige Gründe genannt." : "Hindernis: sonstige Gründe.",
  });

  return groupVariant(fieldTexts, optionTexts);
}

const measureBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Besprochene Maßnahmen",
  blockType: "repeatable",
  required: false,
  additionalFields: measureFields,
}, measureGroupVariant("krankenblatt"), measureGroupVariant("patientenbrief"));

const coProviderReasons: PracticeDocumentationFieldOptionInput[] = [
  { value: "neue_diagnose", label: "Neue Diagnose / Begleiterkrankung" },
  { value: "befundveraenderung", label: "Relevante Befundveränderung" },
  { value: "medikamentenaenderung", label: "Medikamentenänderung" },
  { value: "behandlungsstrategie", label: "Änderung der Behandlungsstrategie" },
  { value: "einschraenkung", label: "Neue Einschränkung / Vorsichtsmaßnahme" },
  { value: "sonstige", label: "Sonstige versorgungsrelevante Information" },
];

const coProviderChanges: PracticeDocumentationFieldOptionInput[] = [
  { value: "einordnung", label: "Ärztliche Einordnung / Verlauf" },
  { value: "therapie", label: "Therapeutisches Vorgehen" },
  { value: "funktion", label: "Funktionelle Einschränkung" },
  { value: "vorsicht", label: "Einschränkung / Vorsichtsmaßnahme" },
  { value: "unterstuetzung", label: "Unterstützungs- oder Pflegebedarf" },
  { value: "koordination", label: "Abgestimmtes weiteres Vorgehen" },
  { value: "sonstige", label: "Sonstige relevante Veränderung" },
];

const coProviderAttachments: PracticeDocumentationFieldOptionInput[] = [
  { value: "medikationsplan", label: "Aktueller Medikationsplan" },
  { value: "facharztbefund", label: "Facharztbefund" },
  { value: "entlassungsbericht", label: "Entlassungsbericht" },
  { value: "laborbefund", label: "Laborbefund" },
  { value: "sonstige", label: "Sonstige Unterlagen" },
];

const coProviderConsiderations: PracticeDocumentationFieldOptionInput[] = [
  { value: "therapieplan", label: "Aktuelles therapeutisches Vorgehen berücksichtigen" },
  { value: "funktion", label: "Funktionelle Einschränkungen berücksichtigen" },
  { value: "vorsicht", label: "Besprochene Vorsichtsmaßnahmen beachten" },
  { value: "kontrolle", label: "Vereinbarte Verlaufskontrolle berücksichtigen" },
  { value: "abstimmung", label: "Weiteres Vorgehen mit der Hausarztpraxis abstimmen" },
  { value: "sonstige", label: "Sonstige Bitte" },
];

const coProviderActions: PracticeDocumentationFieldOptionInput[] = [
  { value: "kontrolle_empfohlen", label: "Hausärztliche Kontrolle empfohlen" },
  { value: "kontrolle_vereinbart", label: "Hausärztliche Kontrolle vereinbart" },
  { value: "labor_veranlasst", label: "Laborkontrolle hausärztlich veranlasst" },
  { value: "medikationsplan_aktualisiert", label: "Medikationsplan aktualisiert" },
  { value: "versorgung_koordiniert", label: "Unterstützende Versorgung koordiniert" },
  { value: "sonstige", label: "Sonstige ergänzende hausärztliche Maßnahme" },
];

const coProviderInput: PracticeDocumentationBlockInput = {
  title: "Mitbehandler informieren (optional; je Empfänger ein Eintrag)",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "inform", label: "Mitbehandlerinformation ausdrücklich gewünscht", type: "checkbox", required: false },
    {
      id: "recipient",
      label: "Empfänger",
      type: "select",
      required: true,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
      options: [
        { value: "facharzt", label: "Facharzt" },
        { value: "pflegedienst", label: "Pflegedienst" },
        { value: "pflegeeinrichtung", label: "Pflegeeinrichtung" },
        { value: "heilmittelerbringer", label: "Heilmittelerbringer" },
        { value: "sonstige", label: "Sonstiger Mitbehandler" },
      ],
    },
    {
      id: "recipient_specialty",
      label: "Fachrichtung",
      type: "select",
      required: true,
      showForFieldId: "recipient",
      showForOptionValues: ["facharzt"],
      options: specialties,
    },
    {
      id: "recipient_specialty_other",
      label: "Weitere Fachrichtung",
      type: "text",
      required: true,
      maxLength: 120,
      showForFieldId: "recipient_specialty",
      showForOptionValues: ["weitere"],
    },
    {
      id: "recipient_other",
      label: "Sonstiger Mitbehandler",
      type: "text",
      required: true,
      maxLength: 160,
      showForFieldId: "recipient",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "information_reason",
      label: "Anlass der Information",
      type: "multi_select",
      required: true,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
      options: coProviderReasons,
    },
    {
      id: "information_reason_other",
      label: "Sonstiger Anlass",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "information_reason",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "relevant_changes",
      label: "Relevante Veränderungen für den Empfänger",
      type: "multi_select",
      required: false,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
      options: coProviderChanges,
    },
    {
      id: "relevant_change_other",
      label: "Sonstige relevante Veränderung",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "relevant_changes",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "attachments",
      label: "Beigefügte Unterlagen (nur tatsächlich beigefügte Unterlagen auswählen)",
      type: "multi_select",
      required: false,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
      options: coProviderAttachments,
    },
    {
      id: "other_attachment",
      label: "Beigefügte sonstige Unterlage",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "attachments",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "considerations",
      label: "Gewünschte Berücksichtigung bei der weiteren Mitbehandlung",
      type: "multi_select",
      required: false,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
      options: coProviderConsiderations,
    },
    {
      id: "consideration_other",
      label: "Sonstige Bitte zur weiteren Mitbehandlung",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "considerations",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "additional_actions",
      label: "Ergänzende hausärztliche Maßnahmen (nur soweit für den Empfänger relevant)",
      type: "multi_select",
      required: false,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
      options: coProviderActions,
    },
    {
      id: "additional_action_other",
      label: "Sonstige ergänzende hausärztliche Maßnahme",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "additional_actions",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "special_note",
      label: "Besondere Hinweise (nur falls erforderlich)",
      type: "textarea",
      required: false,
      maxLength: 400,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
  ],
};

function coProviderGroupVariant(kind: "krankenblatt" | "facharztbrief") {
  const record = kind === "krankenblatt";
  const informOutput: PracticeDocumentationVariantOutputTextInput = {
    outputMode: "text",
    documentationSegments: [{
      kind: "conditional",
      fieldId: "inform",
      optionValue: "ja",
      segments: [{
        kind: "text",
        text: record
          ? "Mitbehandlerinformation ausdrücklich gewünscht."
          : "Mitteilung zur weiteren Mitbehandlung.",
      }],
    }],
  };
  const noOutput = { outputMode: "none" as const };
  const fieldTexts: Record<string, PracticeDocumentationVariantOutputTextInput> = {
    inform: record ? informOutput : noOutput,
    recipient: record
      ? answerText("Empfänger: ", "recipient", ".")
      : noOutput,
    recipient_specialty: record
      ? answerText("Fachrichtung: ", "recipient_specialty", ".")
      : noOutput,
    recipient_specialty_other: record
      ? answerText("Weitere Fachrichtung: ", "recipient_specialty_other", ".")
      : noOutput,
    recipient_other: record
      ? answerText("Mitbehandler: ", "recipient_other", ".")
      : noOutput,
    information_reason: record
      ? answerText("Anlass: ", "information_reason", ".")
      : {
          outputMode: "text",
          documentationSegments: [
            { kind: "text", text: "Mitteilung zur weiteren Mitbehandlung an " },
            { kind: "answerRef", fieldId: "recipient" },
            {
              kind: "conditional",
              fieldId: "recipient",
              optionValue: "facharzt",
              segments: [
                { kind: "text", text: " (" },
                { kind: "answerRef", fieldId: "recipient_specialty" },
                {
                  kind: "conditional",
                  fieldId: "recipient_specialty",
                  optionValue: "weitere",
                  segments: [
                    { kind: "text", text: ": " },
                    { kind: "answerRef", fieldId: "recipient_specialty_other" },
                  ],
                },
                { kind: "text", text: ")" },
              ],
            },
            {
              kind: "conditional",
              fieldId: "recipient",
              optionValue: "sonstige",
              segments: [
                { kind: "text", text: " (" },
                { kind: "answerRef", fieldId: "recipient_other" },
                { kind: "text", text: ")" },
              ],
            },
            { kind: "text", text: ". Anlass: " },
            { kind: "answerRef", fieldId: "information_reason" },
            { kind: "text", text: "." },
          ],
        },
    information_reason_other: answerText("Konkretisierung des sonstigen Anlasses: ", "information_reason_other", "."),
    relevant_changes: answerText("Relevante Veränderungen: ", "relevant_changes", "."),
    relevant_change_other: answerText("Konkretisierung der sonstigen Veränderung: ", "relevant_change_other", "."),
    other_attachment: answerText("Beigefügt: ", "other_attachment", "."),
    consideration_other: answerText("Weitere Bitte: ", "consideration_other", "."),
    additional_action_other: answerText("Ergänzende hausärztliche Maßnahme: ", "additional_action_other", "."),
    special_note: answerText("Besondere Hinweise: ", "special_note"),
  };
  const attachments = optionSentenceMap(coProviderAttachments, {
    medikationsplan: "Beigefügt: aktueller Medikationsplan.",
    facharztbefund: "Beigefügt: Facharztbefund.",
    entlassungsbericht: "Beigefügt: Entlassungsbericht.",
    laborbefund: "Beigefügt: Laborbefund.",
    sonstige: "Beigefügt: sonstige Unterlage.",
  });
  const considerations = optionSentenceMap(coProviderConsiderations, {
    therapieplan: "Bitte das aktuelle therapeutische Vorgehen berücksichtigen.",
    funktion: "Bitte die funktionellen Einschränkungen berücksichtigen.",
    vorsicht: "Bitte die besprochenen Vorsichtsmaßnahmen beachten.",
    kontrolle: "Bitte die vereinbarte Verlaufskontrolle berücksichtigen.",
    abstimmung: "Bitte das weitere Vorgehen mit der Hausarztpraxis abstimmen.",
    sonstige: "Bitte die ergänzende Bitte zur Mitbehandlung beachten.",
  });
  const actions = optionSentenceMap(coProviderActions, {
    kontrolle_empfohlen: "Hausärztliche Kontrolle empfohlen.",
    kontrolle_vereinbart: "Hausärztliche Kontrolle vereinbart.",
    labor_veranlasst: "Laborkontrolle hausärztlich veranlasst.",
    medikationsplan_aktualisiert: "Medikationsplan aktualisiert.",
    versorgung_koordiniert: "Unterstützende Versorgung koordiniert.",
    sonstige: "Ergänzende hausärztliche Maßnahme dokumentiert.",
  });
  for (const outputs of [attachments, considerations, actions]) {
    outputs.sonstige = { outputMode: "none" };
  }
  return groupVariant(fieldTexts, {
    attachments,
    considerations,
    additional_actions: actions,
  });
}

const coProviderBlock: PracticeDocumentationBlockInput = withVariants(
  coProviderInput,
  coProviderGroupVariant("krankenblatt"),
  noOutputVariant(coProviderInput),
  coProviderGroupVariant("facharztbrief"),
);

const controlTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "hausarzt", label: "Hausärztliche Kontrolle" },
  { value: "labor", label: "Laborkontrolle" },
  { value: "facharzt", label: "Fachärztliche Kontrolle" },
  { value: "wiedervorstellung_bedarf", label: "Wiedervorstellung bei Bedarf" },
];

const controlGroup = (kind: "krankenblatt" | "patientenbrief") => {
  const fieldTexts: Record<string, PracticeDocumentationVariantOutputTextInput> = {
    ...(kind === "krankenblatt" ? {
      control_type: answerText("Kontrolle: ", "control_type", "."),
      timeframe: answerText("Kontrollzeitraum: ", "timeframe", "."),
      individual_timeframe: answerText("Individueller Kontrollzeitpunkt: ", "individual_timeframe", "."),
      responsible_party: answerText("Zuständigkeit: ", "responsible_party", "."),
    } : {
      individual_timeframe: answerText("Der individuell festgelegte Kontrollzeitpunkt ist ", "individual_timeframe", "."),
    }),
  };
  const optionTexts: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {};
  if (kind === "patientenbrief") {
    optionTexts.control_type = optionSentenceMap(controlTypes, {
      hausarzt: "Eine hausärztliche Kontrolle wurde besprochen.",
      labor: "Eine Laborkontrolle wurde besprochen.",
      facharzt: "Eine fachärztliche Kontrolle wurde besprochen.",
      wiedervorstellung_bedarf: "Eine Wiedervorstellung bei Bedarf wurde besprochen.",
    });
    optionTexts.timeframe = optionSentenceMap(timeframeOptions, {
      sofort: "Die Kontrolle soll sofort stattfinden.",
      eine_woche: "Die Kontrolle ist innerhalb einer Woche vorgesehen.",
      zwei_wochen: "Die Kontrolle ist innerhalb von zwei Wochen vorgesehen.",
      vier_wochen: "Die Kontrolle ist innerhalb von vier Wochen vorgesehen.",
      drei_monate: "Die Kontrolle ist innerhalb von drei Monaten vorgesehen.",
      sechs_monate: "Die Kontrolle ist innerhalb von sechs Monaten vorgesehen.",
      individuell: "Ein individueller Kontrollzeitpunkt wurde festgehalten.",
    });
    optionTexts.timeframe.individuell = { outputMode: "none" };
    optionTexts.responsible_party = optionSentenceMap(responsibilityOptions, {
      patient: "Sie sind für diese Kontrolle zuständig.",
      hausarztpraxis: "Für diese Kontrolle ist die Hausarztpraxis zuständig.",
      facharzt: "Für diese Kontrolle ist die Facharztpraxis zuständig.",
      gemeinsam: "Sie und die Praxis sind gemeinsam für diese Kontrolle zuständig.",
    });
  }
  return groupVariant(fieldTexts, Object.keys(optionTexts).length > 0 ? optionTexts : undefined);
};

const controlBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Zusätzliche Kontrollen und Wiedervorstellungen",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    {
      id: "control_type",
      label: "Kontrollart (nicht bereits als Maßnahme erfasste Kontrollen)",
      type: "select",
      required: true,
      options: controlTypes,
    },
    {
      id: "timeframe",
      label: "Zeitpunkt / Intervall",
      type: "select",
      required: false,
      options: timeframeOptions,
    },
    {
      id: "individual_timeframe",
      label: "Individueller Zeitpunkt / Intervall",
      type: "text",
      required: false,
      maxLength: 240,
      showForFieldId: "timeframe",
      showForOptionValues: ["individuell"],
    },
    {
      id: "responsible_party",
      label: "Zuständigkeit",
      type: "select",
      required: false,
      options: responsibilityOptions,
    },
  ],
}, controlGroup("krankenblatt"), controlGroup("patientenbrief"));

const safetyNetBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Sicherheitsnetz und Warnsymptome",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "warning_symptom", label: "Tatsächlich besprochenes Warnsymptom", type: "textarea", required: true, maxLength: 1000 },
    { id: "action_if_warning", label: "Besprochene Handlung bei diesem Warnsymptom", type: "textarea", required: false, maxLength: 1000 },
  ],
}, groupVariant({
  warning_symptom: answerText("Besprochenes Warnsymptom: ", "warning_symptom"),
  action_if_warning: answerText("Handlungsempfehlung bei Warnsymptomen: ", "action_if_warning"),
}), groupVariant({
  warning_symptom: answerText("Bitte achten Sie auf dieses Warnsymptom: ", "warning_symptom"),
  action_if_warning: answerText(
    "Wenn dieses Warnsymptom auftritt, gilt folgende Handlungsempfehlung: ",
    "action_if_warning",
  ),
}));

export const FINDING_REVIEW_STANDARD_BLOCKS: readonly FindingReviewStandardBlock[] = [
  { key: "findings", section: 1, input: findingBlock },
  { key: "patient-view", section: 1, input: patientViewBlock },
  { key: "functional-limitations", section: 1, input: functionalLimitationsBlock },
  { key: "patient-concerns", section: 1, input: patientConcernsBlock },
  { key: "counseling", section: 1, input: counselingBlock },
  { key: "understanding", section: 1, input: understandingBlock },
  { key: "measures", section: 2, input: measureBlock },
  { key: "controls", section: 3, input: controlBlock },
  { key: "safety-net", section: 3, input: safetyNetBlock },
  { key: "co-provider", section: 3, input: coProviderBlock },
];

export function getFindingReviewStandardTemplateId(practiceId: string): string {
  return `standard_${FINDING_REVIEW_STANDARD_KEY}_${practiceId}`;
}

export function getFindingReviewStandardBlockId(practiceId: string, blockKey: string): string {
  return `standard_${FINDING_REVIEW_STANDARD_KEY}_${practiceId}_${blockKey.replace(/-/g, "_")}`;
}
