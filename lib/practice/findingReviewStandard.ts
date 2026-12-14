import type {
  PracticeDocumentationBlockInput,
  PracticeDocumentationFieldOptionInput,
  PracticeDocumentationOutputVariantInput,
  PracticeDocumentationSegmentInput,
  PracticeDocumentationVariantOutputTextInput,
} from "@/lib/practice/documentationBlocks";

export const FINDING_REVIEW_STANDARD_NAME = "Befundbesprechung und weiteres Vorgehen";
export const PERSONAL_CARE_PLAN_STANDARD_NAME = "Persönlicher Versorgungsplan";
export const HEALTH_CHECK_STANDARD_NAME = "Gesundheitsuntersuchung";
export const FINDING_REVIEW_STANDARD_KEY = "finding-review";
export const PERSONAL_CARE_PLAN_STANDARD_KEY = "personal-care-plan";
export const HEALTH_CHECK_STANDARD_KEY = "health-check";

export type FindingReviewStandardBlock = {
  key: string;
  section: 1 | 2 | 3;
  input: PracticeDocumentationBlockInput;
};

export type FindingReviewStandardTemplate = {
  key: string;
  name: string;
  sections: readonly [
    readonly string[],
    readonly string[],
    readonly string[],
  ];
};

const noOutput: PracticeDocumentationVariantOutputTextInput = { outputMode: "none" };

function outputText(text: string): PracticeDocumentationVariantOutputTextInput {
  return { outputMode: "text", documentationText: text };
}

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

function selectedListOutput(
  fieldId: string,
  prefix: string,
  suffix = "",
): PracticeDocumentationVariantOutputTextInput {
  return {
    outputMode: "text",
    documentationSegments: [
      { kind: "text", text: prefix },
      { kind: "selectedOptionList", fieldId },
      ...(suffix ? [{ kind: "text" as const, text: suffix }] : []),
    ],
  };
}

function optionTexts(
  options: readonly PracticeDocumentationFieldOptionInput[],
  phrases: Record<string, string>,
): Record<string, PracticeDocumentationVariantOutputTextInput> {
  return Object.fromEntries(options.map(({ value }) => [
    value,
    phrases[value] ? outputText(phrases[value]) : noOutput,
  ]));
}

function variant(
  output: PracticeDocumentationOutputVariantInput,
  introductionText?: string,
): PracticeDocumentationOutputVariantInput {
  return {
    ...output,
    outputFormat: "prose",
    ...(introductionText ? { introductionText } : {}),
  };
}

function repeatable(
  fieldTexts: Record<string, PracticeDocumentationVariantOutputTextInput>,
  optionTextsByField: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {},
): PracticeDocumentationOutputVariantInput {
  return {
    repeatableGroups: {
      __primary: {
        inheritInstanceTexts: true,
        fieldTexts,
        ...(Object.keys(optionTextsByField).length > 0 ? { optionTexts: optionTextsByField } : {}),
      },
    },
  };
}

function noOutputVariant(input: PracticeDocumentationBlockInput): PracticeDocumentationOutputVariantInput {
  const fieldTexts = Object.fromEntries((input.additionalFields ?? []).flatMap((field) =>
    field.id ? [[field.id, noOutput]] : [],
  ));
  const optionTextsByField: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {};
  const addOptions = (fieldId: string, options: readonly PracticeDocumentationFieldOptionInput[]) => {
    optionTextsByField[fieldId] = Object.fromEntries(options.map(({ value }) => [value, noOutput]));
  };
  if (input.blockType === "selection" || input.blockType === "list") {
    addOptions("__primary", (input.options ?? []).flatMap(({ value }) => value ? [{ value, label: "" }] : []));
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
  if (input.blockType === "repeatable") {
    return {
      repeatableGroups: {
        __primary: {
          inheritInstanceTexts: true,
          fieldTexts,
          ...(Object.keys(optionTextsByField).length > 0 ? { optionTexts: optionTextsByField } : {}),
        },
      },
    };
  }
  return {
    outputMode: "none",
    ...(Object.keys(fieldTexts).length > 0 ? { fieldTexts } : {}),
    ...(Object.keys(optionTextsByField).length > 0 ? { optionTexts: optionTextsByField } : {}),
  };
}

function withVariants(
  input: PracticeDocumentationBlockInput,
  patientenbrief: PracticeDocumentationOutputVariantInput,
  krankenblatt: PracticeDocumentationOutputVariantInput,
  facharztbrief?: PracticeDocumentationOutputVariantInput,
): PracticeDocumentationBlockInput {
  return {
    ...input,
    outputVariants: {
      patientenbrief: variant(patientenbrief),
      krankenblatt: variant(krankenblatt),
      facharztbrief: variant(facharztbrief ?? noOutputVariant(input)),
    },
  };
}

function listBlock(
  title: string,
  options: readonly PracticeDocumentationFieldOptionInput[],
  patientPrefix: string,
  recordPrefix: string,
  extra?: Pick<PracticeDocumentationBlockInput, "additionalFields">,
): PracticeDocumentationBlockInput {
  const fragments = Object.fromEntries(options.map(({ value, label }) => [value, label]));
  return withVariants({
    title,
    blockType: "list",
    documentationItemType: "bodyText",
    options: options.map((option) => ({ ...option, documentationText: option.label })),
    ...extra,
  }, {
    documentationSegments: [
      { kind: "text", text: `${patientPrefix} ` },
      { kind: "selectedOptionList", fieldId: "__primary" },
      { kind: "text", text: "." },
    ],
    optionTexts: { __primary: optionTexts(options, fragments) },
  } as PracticeDocumentationOutputVariantInput, {
    documentationSegments: [
      { kind: "text", text: `${recordPrefix} ` },
      { kind: "selectedOptionList", fieldId: "__primary" },
      { kind: "text", text: "." },
    ],
    optionTexts: { __primary: optionTexts(options, fragments) },
  } as PracticeDocumentationOutputVariantInput);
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
  { value: "labor", label: "Laborbefund" },
  { value: "bildgebung", label: "Bildgebung" },
  { value: "funktionsdiagnostik", label: "Funktionsdiagnostik" },
  { value: "sonstiger_befund", label: "Sonstiger Befund" },
];

const findingAssessments: PracticeDocumentationFieldOptionInput[] = [
  { value: "unauffaellig", label: "Unauffälliger Befund" },
  { value: "verdacht_ausgeschlossen", label: "Verdachtsdiagnose ausgeschlossen" },
  { value: "bekannt_unveraendert", label: "Bekannte Erkrankung unverändert" },
  { value: "verbesserung", label: "Verbesserung" },
  { value: "verschlechterung", label: "Verschlechterung" },
  { value: "neue_diagnose", label: "Neue Diagnose" },
  { value: "weiterer_abklaerungsbedarf", label: "Weiterer Abklärungsbedarf" },
];

const findingAssessmentPatient: Record<string, string> = {
  unauffaellig: "Der Befund ist unauffällig.",
  verdacht_ausgeschlossen: "Der zuvor geäußerte Verdacht hat sich nicht bestätigt.",
  bekannt_unveraendert: "Die bekannte Erkrankung ist unverändert.",
  verbesserung: "Der Befund hat sich verbessert.",
  verschlechterung: "Der Befund hat sich verschlechtert.",
  neue_diagnose: "Eine neue Diagnose wurde ärztlich eingeordnet.",
  weiterer_abklaerungsbedarf: "Der Befund muss weiter abgeklärt werden.",
};

const findingBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Befundquelle und ärztliche Einordnung",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "source_type", label: "Befundquelle", type: "select", required: true, options: findingSources },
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
      helperText: "Bitte Fachgebiet kurz ohne abschließenden Punkt angeben.",
      showForFieldId: "specialty",
      showForOptionValues: ["weitere"],
    },
    { id: "assessment", label: "Ärztliche Einordnung", type: "select", required: false, options: findingAssessments },
  ],
}, repeatable({
  specialty: answerText("Fachrichtung: ", "specialty", "."),
  specialty_other: answerText("Fachrichtung: ", "specialty_other", "."),
}, {
  source_type: optionTexts(findingSources, {
    facharztbericht: "Der Befund wurde anhand eines Facharztberichts eingeordnet.",
    krankenhausbericht: "Der Befund wurde anhand eines Krankenhausberichts eingeordnet.",
    labor: "Der Laborbefund wurde ärztlich eingeordnet.",
    bildgebung: "Der Bildgebungsbefund wurde ärztlich eingeordnet.",
    funktionsdiagnostik: "Der Funktionsbefund wurde ärztlich eingeordnet.",
    sonstiger_befund: "Ein weiterer Befund wurde eingeordnet.",
  }),
  assessment: optionTexts(findingAssessments, findingAssessmentPatient),
}), repeatable({
  source_type: answerText("Befund: ", "source_type", "."),
  specialty: answerText("Fachrichtung: ", "specialty", "."),
  specialty_other: answerText("Fachrichtung: ", "specialty_other", "."),
}, {
  assessment: optionTexts(findingAssessments, Object.fromEntries(findingAssessments.map(({ value, label }) => [
    value,
    `Einordnung: ${label}.`,
  ]))),
}), { outputMode: "none" });
findingBlock.outputVariants!.patientenbrief = variant(
  findingBlock.outputVariants!.patientenbrief!,
  "Liebe Patientin, lieber Patient,\n\nwir haben den aktuellen Befund gemeinsam eingeordnet und besprochen, was nun wichtig ist.",
);

const symptoms: PracticeDocumentationFieldOptionInput[] = [
  { value: "beschwerdefrei", label: "Beschwerdefrei" },
  { value: "gebessert", label: "Beschwerden gebessert" },
  { value: "unveraendert", label: "Beschwerden unverändert" },
  { value: "zunehmend", label: "Beschwerden zunehmend" },
  { value: "neu", label: "Neue Beschwerden" },
];

const patientViewBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Aktuelle Beschwerden",
  blockType: "selection",
  options: symptoms.map((option) => ({ ...option, documentationText: option.label })),
}, {
  optionTexts: {
    __primary: optionTexts(symptoms, {
      beschwerdefrei: "Sie berichten, beschwerdefrei zu sein.",
      gebessert: "Ihre Beschwerden haben sich gebessert.",
      unveraendert: "Ihre Beschwerden sind unverändert.",
      zunehmend: "Ihre Beschwerden haben zugenommen.",
      neu: "Sie berichten über neue Beschwerden.",
    }),
  },
}, {
  optionTexts: {
    __primary: optionTexts(symptoms, {
      beschwerdefrei: "Beschwerdefrei.",
      gebessert: "Beschwerden gebessert.",
      unveraendert: "Beschwerden unverändert.",
      zunehmend: "Beschwerden zunehmend.",
      neu: "Neue Beschwerden.",
    }),
  },
});

const functionalLimitations: PracticeDocumentationFieldOptionInput[] = [
  { value: "belastbarkeit", label: "Belastbarkeit eingeschränkt" },
  { value: "mobilitaet", label: "Mobilität eingeschränkt" },
  { value: "alltag", label: "Alltagsaktivitäten erschwert" },
  { value: "teilhabe", label: "Berufliche oder soziale Teilhabe eingeschränkt" },
  { value: "sonstige", label: "Weitere Einschränkung" },
];

const functionalLimitationsBlock = listBlock(
  "Funktionelle Einschränkungen (falls vorhanden)",
  functionalLimitations,
  "Sie berichten über folgende funktionelle Einschränkungen:",
  "Funktionelle Einschränkungen:",
  {
    additionalFields: [{
      id: "functional_limitation_other",
      label: "Weitere funktionelle Einschränkung",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte Einschränkung kurz und neutral beschreiben.",
      showForOptionValues: ["sonstige"],
    }],
  },
);
functionalLimitationsBlock.outputVariants!.patientenbrief!.fieldTexts = {
  functional_limitation_other: answerText("Weitere Einschränkung: ", "functional_limitation_other"),
};
functionalLimitationsBlock.outputVariants!.krankenblatt!.fieldTexts = {
  functional_limitation_other: answerText("Weitere Einschränkung: ", "functional_limitation_other"),
};
functionalLimitationsBlock.outputVariants!.krankenblatt!.documentationSegments = [
  { kind: "text", text: "Funktion: " },
  { kind: "selectedOptionList", fieldId: "__primary" },
  { kind: "text", text: "." },
];
functionalLimitationsBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!.sonstige = noOutput;
functionalLimitationsBlock.outputVariants!.krankenblatt!.optionTexts!.__primary!.sonstige = noOutput;

const patientConcernsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Sorgen und offene Anliegen",
  blockType: "text",
  text: "Sorgen, Unsicherheiten oder offene Fragen (falls angesprochen)",
  helperText: "Bitte Anliegen kurz und neutral formulieren; Stichpunkte genügen.",
}, {
  documentationSegments: [
    { kind: "text", text: "Sie haben folgende Anliegen angesprochen: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
}, {
  documentationSegments: [
    { kind: "text", text: "Anliegen: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
});

const counselingTopics: PracticeDocumentationFieldOptionInput[] = [
  { value: "befundbedeutung", label: "Bedeutung des Befundes" },
  { value: "krankheitsbild", label: "Krankheitsbild" },
  { value: "prognose", label: "Mögliche Prognose" },
  { value: "gesundheitliche_risiken", label: "Gesundheitliche Risiken" },
  { value: "behandlungsmoeglichkeiten", label: "Behandlungsmöglichkeiten" },
  { value: "folgen_ohne_behandlung", label: "Mögliche Folgen ohne Behandlung" },
];

const counselingBlock = listBlock(
  "Tatsächlich besprochene Beratungsthemen",
  counselingTopics,
  "Zu den besprochenen Themen gehörten:",
  "Besprochen:",
);
counselingBlock.outputVariants!.patientenbrief!.optionTexts!.__primary = optionTexts(counselingTopics, {
  befundbedeutung: "Bedeutung des Befundes",
  krankheitsbild: "Krankheitsbild",
  prognose: "mögliche Prognose",
  gesundheitliche_risiken: "gesundheitliche Risiken",
  behandlungsmoeglichkeiten: "Behandlungsmöglichkeiten",
  folgen_ohne_behandlung: "mögliche Folgen ohne Behandlung",
});
counselingBlock.outputVariants!.krankenblatt!.optionTexts!.__primary = optionTexts(counselingTopics, {
  befundbedeutung: "Befundbedeutung",
  krankheitsbild: "Krankheitsbild",
  prognose: "mögliche Prognose",
  gesundheitliche_risiken: "Risiken",
  behandlungsmoeglichkeiten: "Behandlungsmöglichkeiten",
  folgen_ohne_behandlung: "Folgen ohne Behandlung",
});

const understandingOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "verstanden", label: "Verständnis bestätigt" },
  { value: "weitere_erklaerung", label: "Weiterer Erklärungsbedarf" },
];

const understandingBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Verständnis und weiterer Erklärungsbedarf",
  blockType: "selection",
  options: understandingOptions.map((option) => ({ ...option, documentationText: option.label })),
  additionalFields: [{
    id: "further_explanation",
    label: "Was soll weiter erklärt werden?",
    type: "textarea",
    required: false,
    maxLength: 1000,
    helperText: "Bitte offene Frage oder Erklärungsbedarf kurz benennen.",
    showForOptionValues: ["weitere_erklaerung"],
  }],
}, {
  optionTexts: {
    __primary: optionTexts(understandingOptions, {
      verstanden: "Sie haben bestätigt, die besprochenen Inhalte verstanden zu haben.",
      weitere_erklaerung: "Sie haben weiteren Erklärungsbedarf angesprochen.",
    }),
  },
  fieldTexts: { further_explanation: answerText("Noch offen ist: ", "further_explanation") },
}, {
  optionTexts: {
    __primary: optionTexts(understandingOptions, {
      verstanden: "Verständnis bestätigt.",
      weitere_erklaerung: "Weiterer Erklärungsbedarf.",
    }),
  },
  fieldTexts: { further_explanation: answerText("Weiter zu erklären: ", "further_explanation") },
});

const therapyGoalsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Individuelle Therapieziele",
  blockType: "repeatable",
  required: false,
  additionalFields: [{
    id: "goal",
    label: "Ziel",
    type: "textarea",
    required: true,
    maxLength: 500,
    helperText: "Bitte das von der Patientin oder dem Patienten benannte Ziel kurz festhalten.",
  }, {
    id: "priority",
    label: "Bedeutung oder Priorität (optional)",
    type: "text",
    required: false,
    maxLength: 240,
    helperText: "Bitte Priorität kurz als Stichwort ohne abschließenden Punkt angeben.",
  }],
}, repeatable({
  goal: answerText("Als Therapieziel wurde genannt: ", "goal"),
  priority: answerText("Priorität: ", "priority", "."),
}), repeatable({
  goal: answerText("Ziel: ", "goal"),
  priority: answerText("Priorität: ", "priority", "."),
}));

const measureTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "labor", label: "Laborkontrolle" },
  { value: "bildgebung", label: "Bildgebung" },
  { value: "facharzt", label: "Fachärztliche Abklärung oder Weiterbehandlung" },
  { value: "medikament", label: "Medikamentöse Behandlung" },
  { value: "heilmittel", label: "Heilmittelbehandlung" },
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

const specialistVisitTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "erstabklaerung", label: "Erstabklärung" },
  { value: "weiterbehandlung", label: "Weiterbehandlung" },
  { value: "verlaufskontrolle", label: "Verlaufskontrolle" },
];

const specialistUrgencies: PracticeDocumentationFieldOptionInput[] = [
  { value: "regulaer", label: "Regulär" },
  { value: "zeitnah", label: "Zeitnah" },
  { value: "dringlich", label: "Dringlich" },
];

const lifestyleGoals: PracticeDocumentationFieldOptionInput[] = [
  { value: "rauchstopp", label: "Rauchstopp" },
  { value: "ernaehrung", label: "Ernährung" },
  { value: "bewegung", label: "Bewegung" },
  { value: "gewichtsreduktion", label: "Gewichtsreduktion" },
  { value: "alkoholreduktion", label: "Alkoholreduktion" },
];

const readinessOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "bereit", label: "Bereit" },
  { value: "unsicher", label: "Unsicher" },
  { value: "derzeit_nicht_bereit", label: "Derzeit nicht bereit" },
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
    helperText: "Bitte Fachgebiet kurz ohne abschließenden Punkt angeben.",
    showForFieldId: "specialty",
    showForOptionValues: ["weitere"],
  },
  {
    id: "specialist_visit_type",
    label: "Art der fachärztlichen Vorstellung",
    type: "select",
    required: true,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt"],
    options: specialistVisitTypes,
  },
  {
    id: "specialist_urgency",
    label: "Dringlichkeit der fachärztlichen Vorstellung",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt"],
    options: specialistUrgencies,
  },
  {
    id: "medication_change",
    label: "Medikamentöse Veränderung",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["medikament"],
    options: [
      { value: "unveraendert", label: "Fortführung unverändert" },
      { value: "neueinstellung", label: "Neueinstellung" },
      { value: "dosisanpassung", label: "Dosisanpassung" },
      { value: "umstellung", label: "Umstellung" },
      { value: "absetzen", label: "Absetzen" },
      { value: "einnahme_besprochen", label: "Einnahme besprochen" },
    ],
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
    options: readinessOptions,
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
    helperText: "Bitte konkrete Vereinbarung neutral als Satz oder Stichpunkt formulieren.",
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
    options: [
      { value: "nutzen_risiken", label: "Nutzen und Risiken der Maßnahme" },
      { value: "folgen_ablehnung", label: "Mögliche Folgen der Ablehnung" },
      { value: "alternativen", label: "Alternativen" },
      { value: "alternatives_vorgehen", label: "Alternatives Vorgehen vereinbart" },
    ],
  },
  {
    id: "refusal_details",
    label: "Individuelle Ergänzung zur tatsächlich erfolgten Aufklärung",
    type: "textarea",
    required: false,
    maxLength: 400,
    helperText: "Bitte tatsächlich erfolgte Aufklärung ergänzen.",
    showForFieldId: "patient_decision",
    showForOptionValues: ["abgelehnt"],
  },
  {
    id: "other_measure",
    label: "Sonstige Maßnahme (nur falls keine Auswahl passt)",
    type: "textarea",
    required: false,
    maxLength: 300,
    helperText: "Bitte Maßnahme und konkrete Vereinbarung kurz beschreiben.",
    showForFieldId: "measure_type",
    showForOptionValues: ["sonstiges"],
  },
] satisfies NonNullable<PracticeDocumentationBlockInput["additionalFields"]>;

const measurePatientPhrases: Record<string, string> = {
  labor: "Eine Laborkontrolle wurde als nächster Schritt besprochen.",
  bildgebung: "Eine Bildgebung wurde als nächster Schritt besprochen.",
  facharzt: "Wir haben eine fachärztliche Vorstellung besprochen.",
  medikament: "Eine medikamentöse Behandlung wurde besprochen.",
  heilmittel: "Eine Heilmittelbehandlung wurde besprochen.",
  rehabilitation: "Eine Rehabilitation wurde besprochen.",
  lebensstil: "Eine Lebensstiländerung wurde besprochen.",
  unterstuetzung: "Wir haben ein unterstützendes Angebot besprochen.",
  sonstiges: "Eine weitere Maßnahme wurde besprochen.",
};

function measureVariant(kind: "patientenbrief" | "krankenblatt"): PracticeDocumentationOutputVariantInput {
  const patient = kind === "patientenbrief";
  const changeOptions = measureFields.find(({ id }) => id === "medication_change")!.options!;
  const refusalTopics = measureFields.find(({ id }) => id === "refusal_topics")!.options!;
  const supportTypeOptions = measureFields.find(({ id }) => id === "support_type")!.options!;
  const optionMap: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {
    measure_type: optionTexts(measureTypes, patient ? measurePatientPhrases : {
      labor: "Labor.",
      bildgebung: "Bildgebung.",
      facharzt: "Facharzt.",
      medikament: "Medikation.",
      heilmittel: "Heilmittel.",
      rehabilitation: "Rehabilitation.",
      lebensstil: "Lebensstil.",
      unterstuetzung: "Unterstützung.",
      sonstiges: "Sonstige Maßnahme.",
    }),
    patient_decision: optionTexts(decisionOptions, patient ? {
      einverstanden: "Sie sind damit einverstanden.",
      teilweise: "Sie sind damit teilweise einverstanden.",
      unentschlossen: "Sie sind noch unentschlossen.",
      bedenkzeit: "Sie möchten sich Bedenkzeit nehmen.",
      abgelehnt: "Sie haben den Vorschlag abgelehnt.",
    } : {
      einverstanden: "Zustimmung.",
      teilweise: "Teilweise Zustimmung.",
      unentschlossen: "Unentschlossen.",
      bedenkzeit: "Bedenkzeit.",
      abgelehnt: "Abgelehnt.",
    }),
    medication_change: optionTexts(changeOptions, Object.fromEntries(changeOptions.map(({ value, label }) => [
      value,
      patient ? ({
        unveraendert: "Eine unveränderte Fortführung wurde besprochen.",
        neueinstellung: "Eine Neueinstellung wurde besprochen.",
        dosisanpassung: "Eine Dosisanpassung wurde besprochen.",
        umstellung: "Eine Umstellung wurde besprochen.",
        absetzen: "Ein Absetzen wurde besprochen.",
        einnahme_besprochen: "Die Einnahme wurde besprochen.",
      }[value] ?? label) : ({
        unveraendert: "Unverändert.",
        neueinstellung: "Neueinstellung.",
        dosisanpassung: "Dosisanpassung.",
        umstellung: "Umstellung.",
        absetzen: "Absetzen.",
        einnahme_besprochen: "Einnahme besprochen.",
      }[value] ?? label),
    ]))),
    specialist_visit_type: optionTexts(specialistVisitTypes, patient ? {
      erstabklaerung: "Art der Vorstellung: Erstabklärung.",
      weiterbehandlung: "Art der Vorstellung: Weiterbehandlung.",
      verlaufskontrolle: "Art der Vorstellung: Verlaufskontrolle.",
    } : {
      erstabklaerung: "Erstabklärung.",
      weiterbehandlung: "Weiterbehandlung.",
      verlaufskontrolle: "Verlaufskontrolle.",
    }),
    specialist_urgency: optionTexts(specialistUrgencies, patient ? {
      regulaer: "Die Vorstellung ist regulär vorgesehen.",
      zeitnah: "Die Vorstellung ist zeitnah vorgesehen.",
      dringlich: "Die Vorstellung ist dringend vorgesehen.",
    } : {
      regulaer: "Dringlichkeit: regulär.",
      zeitnah: "Dringlichkeit: zeitnah.",
      dringlich: "Dringlichkeit: dringlich.",
    }),
    lifestyle_goals: optionTexts(lifestyleGoals, {
      rauchstopp: patient ? "Rauchstopp" : "Rauchstopp",
      ernaehrung: patient ? "eine Ernährungsumstellung" : "Ernährung",
      bewegung: patient ? "mehr Bewegung" : "Bewegung",
      gewichtsreduktion: patient ? "Gewichtsreduktion" : "Gewichtsreduktion",
      alkoholreduktion: patient ? "Alkoholreduktion" : "Alkoholreduktion",
    }),
    readiness: optionTexts(readinessOptions, patient ? {
      bereit: "Sie sind bereit, die Veränderung umzusetzen.",
      unsicher: "Sie sind noch unsicher.",
      derzeit_nicht_bereit: "Sie möchten die Veränderung derzeit nicht umsetzen.",
    } : {
      bereit: "Bereit.",
      unsicher: "Unsicher.",
      derzeit_nicht_bereit: "Derzeit nicht bereit.",
    }),
    support_type: optionTexts(supportTypeOptions, patient ? {
      diga: "Konkret ging es um eine DiGA.",
      ernaehrungsberatung: "Konkret ging es um eine Ernährungsberatung.",
      rehasport: "Konkret ging es um Rehasport.",
      praeventionskurs: "Konkret ging es um einen Präventionskurs.",
      selbsthilfe: "Konkret ging es um eine Selbsthilfegruppe.",
      sozialberatung: "Konkret ging es um eine Sozialberatung.",
    } : {
      diga: "DiGA.",
      ernaehrungsberatung: "Ernährungsberatung.",
      rehasport: "Rehasport.",
      praeventionskurs: "Präventionskurs.",
      selbsthilfe: "Selbsthilfe.",
      sozialberatung: "Sozialberatung.",
    }),
    barriers: optionTexts(barriers, {
      organisatorisch: patient ? "organisatorische Gründe" : "organisatorisch",
      zeitlich: patient ? "zeitliche Gründe" : "zeitlich",
      finanziell: patient ? "finanzielle Gründe" : "finanziell",
      sprachlich: patient ? "sprachliche Gründe" : "sprachlich",
      persoenliche_bedenken: patient ? "persönliche Bedenken" : "persönliche Bedenken",
      sonstige_hindernisse: patient ? "sonstige Hindernisse" : "sonstige Hindernisse",
    }),
    refusal_topics: optionTexts(refusalTopics, Object.fromEntries(refusalTopics.map(({ value, label }) => [
      value,
      patient ? ({
        nutzen_risiken: "Nutzen und Risiken wurden besprochen.",
        folgen_ablehnung: "Mögliche Folgen der Ablehnung wurden besprochen.",
        alternativen: "Alternativen wurden besprochen.",
        alternatives_vorgehen: "Ein alternatives Vorgehen wurde vereinbart.",
      }[value] ?? label) : ({
        nutzen_risiken: "Aufklärung: Nutzen/Risiken;",
        folgen_ablehnung: "Folgen der Ablehnung;",
        alternativen: "Alternativen besprochen.",
        alternatives_vorgehen: "Alternatives Vorgehen vereinbart.",
      }[value] ?? label),
    ]))),
    implementation_status: optionTexts(implementationOptions, Object.fromEntries(implementationOptions.map(({ value, label }) => [
      value,
      patient ? ({
        vereinbart: "Die Umsetzung wurde vereinbart.",
        heute_veranlasst: "Die Umsetzung wurde heute veranlasst.",
        bereits_erfolgt: "Bereits erfolgt.",
        ausstehend: "Die Umsetzung steht noch aus.",
      }[value] ?? label) : ({
        vereinbart: "Vereinbart.",
        heute_veranlasst: "Heute veranlasst.",
        bereits_erfolgt: "Bereits erfolgt.",
        ausstehend: "Ausstehend.",
      }[value] ?? label),
    ]))),
    responsible_party: optionTexts(responsibilityOptions, Object.fromEntries(responsibilityOptions.map(({ value, label }) => [
      value,
      patient ? ({
        patient: "Sie übernehmen die Organisation.",
        hausarztpraxis: "Die Hausarztpraxis ist zuständig.",
        facharzt: "Die Facharztpraxis ist zuständig.",
        gemeinsam: "Sie und die Praxis kümmern sich gemeinsam darum.",
      }[value] ?? label) : ({
        patient: "Patient/in zuständig.",
        hausarztpraxis: "Hausarztpraxis zuständig.",
        facharzt: "Facharztpraxis zuständig.",
        gemeinsam: "Gemeinsam zuständig.",
      }[value] ?? label),
    ]))),
    timeframe: optionTexts(timeframeOptions, Object.fromEntries(timeframeOptions.map(({ value, label }) => [
      value,
      patient ? ({
        sofort: "Zeitrahmen: sofort.",
        eine_woche: "Zeitrahmen: innerhalb einer Woche.",
        zwei_wochen: "Zeitrahmen: innerhalb von zwei Wochen.",
        vier_wochen: "Zeitrahmen: innerhalb von vier Wochen.",
        drei_monate: "Zeitrahmen: innerhalb von drei Monaten.",
        sechs_monate: "Zeitrahmen: innerhalb von sechs Monaten.",
        individuell: "Ein individueller Zeitrahmen wurde vereinbart.",
      }[value] ?? label) : ({
        sofort: "Sofort.",
        eine_woche: "1 Wo.",
        zwei_wochen: "2 Wo.",
        vier_wochen: "4 Wo.",
        drei_monate: "3 Mon.",
        sechs_monate: "6 Mon.",
        individuell: "Individuell.",
      }[value] ?? label),
    ]))),
  };

  return repeatable({
    specialty: answerText("Fachrichtung: ", "specialty", "."),
    specialty_other: answerText("Fachrichtung: ", "specialty_other", "."),
    lifestyle_goals: selectedListOutput(
      "lifestyle_goals",
      patient ? "Als besprochene Lebensstilziele wurden " : "Lebensstilziele: ",
      ".",
    ),
    barriers: selectedListOutput(
      "barriers",
      patient ? "Als Umsetzungshindernisse wurden genannt: " : "Hindernisse: ",
      ".",
    ),
    recommended: outputText(patient ? "Wir empfehlen Ihnen diesen Schritt." : "Empfohlen."),
    individual_timeframe: answerText(patient ? "Individueller Zeitrahmen: " : "Zeitrahmen: ", "individual_timeframe"),
    refusal_details: answerText(patient ? "Zusätzlich tatsächlich erläutert: " : "Aufklärung ergänzt: ", "refusal_details"),
    other_measure: answerText(patient ? "Konkret besprochen wurde: " : "Maßnahme: ", "other_measure"),
  }, optionMap);
}

const measureBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Besprochene Maßnahmen",
  blockType: "repeatable",
  required: false,
  additionalFields: measureFields,
}, {
  ...measureVariant("patientenbrief"),
  introductionText: "Folgende Maßnahmen und das weitere Vorgehen haben wir gemeinsam besprochen:",
}, measureVariant("krankenblatt"));

const controlTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "hausarzt", label: "Hausärztliche Kontrolle" },
  { value: "labor", label: "Laborkontrolle" },
  { value: "facharzt", label: "Fachärztliche Kontrolle" },
  { value: "wiedervorstellung_bedarf", label: "Wiedervorstellung bei Bedarf" },
  { value: "plan_aktualisierung", label: "Aktualisierung des Versorgungsplans" },
];

const controlBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Kontrollen und Aktualisierung",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "control_type", label: "Kontrolle oder Aktualisierung", type: "select", required: true, options: controlTypes },
    { id: "timeframe", label: "Zeitpunkt / Intervall", type: "select", required: false, options: timeframeOptions },
    {
      id: "individual_timeframe",
      label: "Individueller Zeitpunkt / Intervall",
      type: "text",
      required: false,
      maxLength: 240,
      helperText: "Bitte vereinbarten Zeitpunkt oder Zeitraum ohne abschließenden Punkt angeben.",
      showForFieldId: "timeframe",
      showForOptionValues: ["individuell"],
    },
    { id: "responsible_party", label: "Zuständigkeit", type: "select", required: false, options: responsibilityOptions },
  ],
}, repeatable({
  individual_timeframe: answerText("Der individuell vereinbarte Zeitpunkt ist ", "individual_timeframe", "."),
}, {
  control_type: optionTexts(controlTypes, {
    hausarzt: "Eine hausärztliche Kontrolle ist vorgesehen.",
    labor: "Eine Laborkontrolle ist vorgesehen.",
    facharzt: "Eine fachärztliche Kontrolle ist vorgesehen.",
    wiedervorstellung_bedarf: "Eine Wiedervorstellung bei Bedarf ist vorgesehen.",
    plan_aktualisierung: "Eine Aktualisierung des Versorgungsplans ist vorgesehen.",
  }),
  timeframe: optionTexts(timeframeOptions, {
    sofort: "Zeitpunkt: sofort.",
    eine_woche: "Zeitpunkt: innerhalb einer Woche.",
    zwei_wochen: "Zeitpunkt: innerhalb von zwei Wochen.",
    vier_wochen: "Zeitpunkt: innerhalb von vier Wochen.",
    drei_monate: "Zeitpunkt: innerhalb von drei Monaten.",
    sechs_monate: "Zeitpunkt: innerhalb von sechs Monaten.",
    individuell: "Ein individueller Zeitraum wurde vereinbart.",
  }),
  responsible_party: optionTexts(responsibilityOptions, {
    patient: "Sie übernehmen die Organisation.",
    hausarztpraxis: "Zuständig ist die Hausarztpraxis.",
    facharzt: "Zuständig ist die Facharztpraxis.",
    gemeinsam: "Sie und die Praxis kümmern sich gemeinsam darum.",
  }),
}), repeatable({
  individual_timeframe: answerText("Zeitpunkt: ", "individual_timeframe", "."),
}, {
  control_type: optionTexts(controlTypes, {
    hausarzt: "Hausarztkontrolle.",
    labor: "Laborkontrolle.",
    facharzt: "Facharztkontrolle.",
    wiedervorstellung_bedarf: "Wiedervorstellung bei Bedarf.",
    plan_aktualisierung: "Versorgungsplan aktualisieren.",
  }),
  timeframe: optionTexts(timeframeOptions, {
    sofort: "Sofort.",
    eine_woche: "1 Wo.",
    zwei_wochen: "2 Wo.",
    vier_wochen: "4 Wo.",
    drei_monate: "3 Mon.",
    sechs_monate: "6 Mon.",
    individuell: "Individuell.",
  }),
  responsible_party: optionTexts(responsibilityOptions, Object.fromEntries(responsibilityOptions.map(({ value, label }) => [
    value,
    `${label} zuständig.`,
  ]))),
}));

const safetyNetBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Sicherheitsnetz",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    {
      id: "warning_symptom",
      label: "Tatsächlich besprochenes Warnsymptom",
      type: "textarea",
      required: true,
      maxLength: 1000,
      helperText: "Bitte nur tatsächlich besprochenes Warnsymptom dokumentieren.",
    },
    {
      id: "action_if_warning",
      label: "Besprochene Handlung bei diesem Warnsymptom",
      type: "textarea",
      required: false,
      maxLength: 1000,
      helperText: "Bitte tatsächlich besprochene Handlung kurz festhalten.",
    },
  ],
}, repeatable({
  warning_symptom: answerText("Bitte achten Sie auf folgendes Warnsymptom: ", "warning_symptom"),
  action_if_warning: answerText("Falls es auftritt: ", "action_if_warning"),
}), repeatable({
  warning_symptom: answerText("Warnsymptom: ", "warning_symptom"),
  action_if_warning: answerText("Vorgehen: ", "action_if_warning"),
}));

const careSituationBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Aktuelle Versorgungssituation",
  blockType: "text",
  text: "Aktuelle Versorgungssituation",
  required: false,
  helperText: "Bitte relevante Versorgungssituation kurz und neutral beschreiben; keine Diagnosen oder PVS-Daten erneut erfassen.",
}, {
  documentationSegments: [
    { kind: "text", text: "Ihre aktuelle Versorgungssituation: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
}, {
  documentationSegments: [
    { kind: "text", text: "Versorgung: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
});
careSituationBlock.outputVariants!.patientenbrief = variant(
  careSituationBlock.outputVariants!.patientenbrief!,
  "Liebe Patientin, lieber Patient,\n\nwir haben Ihre aktuelle Versorgungssituation gemeinsam eingeordnet. Diese Übersicht fasst die besprochenen Inhalte und – soweit vereinbart – die nächsten Schritte zusammen.",
);

const specialistCareBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Fachärztliche Betreuung",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "specialty", label: "Fachrichtung", type: "select", required: true, options: specialties },
    {
      id: "care_aspect",
      label: "Für die Versorgung relevanter Aspekt",
      type: "textarea",
      required: false,
      maxLength: 400,
      helperText: "Bitte nur für die Versorgung relevante Information erfassen.",
    },
  ],
}, repeatable({
  specialty: answerText("Die fachärztliche Betreuung erfolgt im Gebiet ", "specialty", "."),
  care_aspect: answerText("Für die Versorgung wichtig: ", "care_aspect"),
}), repeatable({
  specialty: answerText("FA: ", "specialty", "."),
  care_aspect: answerText("Aspekt: ", "care_aspect"),
}));

const careOrganizationBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Versorgungsorganisation und Unterstützung",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    {
      id: "support",
      label: "Unterstützung oder Angebot",
      type: "textarea",
      required: true,
      maxLength: 400,
      helperText: "Bitte Unterstützung knapp und neutral beschreiben; Stichpunkte genügen.",
    },
    {
      id: "participation",
      label: "Beteiligung oder Zuständigkeit",
      type: "text",
      required: false,
      maxLength: 240,
      helperText: "Bitte konkrete Beteiligung oder Zuständigkeit festhalten.",
    },
  ],
}, repeatable({
  support: answerText("Als Unterstützung ist vorgesehen: ", "support"),
  participation: answerText("Beteiligt sind: ", "participation", "."),
}), repeatable({
  support: answerText("Unterstützung: ", "support"),
  participation: answerText("Beteiligung: ", "participation", "."),
}));

const planAgreementsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Individuelle Vereinbarungen zum Versorgungsplan",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    {
      id: "agreement",
      label: "Vereinbarung",
      type: "textarea",
      required: true,
      maxLength: 500,
      helperText: "Bitte konkrete Vereinbarung dokumentieren.",
    },
    { id: "responsible_party", label: "Zuständigkeit", type: "select", required: false, options: responsibilityOptions },
  ],
}, repeatable({
  agreement: answerText("Individuell vereinbart: ", "agreement"),
}, {
  responsible_party: optionTexts(responsibilityOptions, Object.fromEntries(responsibilityOptions.map(({ value, label }) => [
    value,
    value === "patient" ? "Sie kümmern sich darum." : `Zuständig ist ${label.toLowerCase()}.`,
  ]))),
}), repeatable({
  agreement: answerText("Vereinbarung: ", "agreement"),
}, {
  responsible_party: optionTexts(responsibilityOptions, Object.fromEntries(responsibilityOptions.map(({ value, label }) => [
    value,
    `Zuständigkeit: ${label}.`,
  ]))),
}));

const healthHistoryBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Anamnese und gesundheitliche Anliegen",
  blockType: "text",
  text: "Relevante Angaben aus der Anamnese",
  required: false,
  helperText: "Bitte für die Gesundheitsuntersuchung relevante Angaben kurz zusammenfassen; keine PVS-Daten wiederholen.",
}, {
  documentationSegments: [
    { kind: "text", text: "Sie haben folgende gesundheitliche Angaben gemacht: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
}, {
  documentationSegments: [
    { kind: "text", text: "Anamnese: " },
    { kind: "answerRef", fieldId: "__primary" },
  ],
});
healthHistoryBlock.outputVariants!.patientenbrief = variant(
  healthHistoryBlock.outputVariants!.patientenbrief!,
  "Liebe Patientin, lieber Patient,\n\nbei Ihrer Gesundheitsuntersuchung haben wir die im Gespräch erfassten gesundheitlichen Angaben festgehalten.",
);

const riskFactors: PracticeDocumentationFieldOptionInput[] = [
  { value: "tabakkonsum", label: "Tabakkonsum" },
  { value: "bewegungsmangel", label: "Bewegungsmangel" },
  { value: "ernaehrung", label: "Ernährungsbezogener Risikofaktor" },
  { value: "familiaere_belastung", label: "Familiäre Belastung" },
  { value: "sonstiges", label: "Weiterer erhobener Risikofaktor" },
];
const riskFactorsBlock = listBlock(
  "Erhobene Risikofaktoren",
  riskFactors,
  "Im Gespräch wurden folgende Risikofaktoren festgehalten:",
  "Risikofaktoren:",
  {
    additionalFields: [{
      id: "risk_factor_other",
      label: "Weiterer Risikofaktor",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte nur tatsächlich erhobenen Faktor kurz benennen.",
      showForOptionValues: ["sonstiges"],
    }],
  },
);
riskFactorsBlock.outputVariants!.patientenbrief!.optionTexts!.__primary = optionTexts(riskFactors, {
  tabakkonsum: "Tabakkonsum",
  bewegungsmangel: "Bewegungsmangel",
  ernaehrung: "ernährungsbezogener Risikofaktor",
  familiaere_belastung: "familiäre Belastung",
});
riskFactorsBlock.outputVariants!.krankenblatt!.optionTexts!.__primary = optionTexts(riskFactors, {
  tabakkonsum: "Tabakkonsum",
  bewegungsmangel: "Bewegungsmangel",
  ernaehrung: "ernährungsbezogener Risikofaktor",
  familiaere_belastung: "familiäre Belastung",
});
riskFactorsBlock.outputVariants!.patientenbrief!.fieldTexts = {
  risk_factor_other: answerText("Weiterer erhobener Risikofaktor: ", "risk_factor_other"),
};
riskFactorsBlock.outputVariants!.krankenblatt!.fieldTexts = {
  risk_factor_other: answerText("Weiterer Risikofaktor: ", "risk_factor_other"),
};
riskFactorsBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!.sonstiges = noOutput;
riskFactorsBlock.outputVariants!.krankenblatt!.optionTexts!.__primary!.sonstiges = noOutput;

const preventionTopics: PracticeDocumentationFieldOptionInput[] = [
  { value: "vorsorge", label: "Vorsorge" },
  { value: "bewegung", label: "Bewegung" },
  { value: "ernaehrung", label: "Ernährung" },
  { value: "rauchstopp", label: "Rauchstopp" },
  { value: "alkohol", label: "Alkohol" },
  { value: "sonstiges", label: "Weiteres Präventionsthema" },
];
const preventionBlock = listBlock(
  "Vorsorge und Prävention",
  preventionTopics,
  "Besprochene Präventionsthemen:",
  "Besprochen:",
  {
    additionalFields: [{
      id: "prevention_other",
      label: "Weiteres Präventionsthema",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte Thema kurz angeben.",
      showForOptionValues: ["sonstiges"],
    }],
  },
);
preventionBlock.outputVariants!.patientenbrief!.fieldTexts = {
  prevention_other: answerText("Weiteres Thema: ", "prevention_other"),
};
preventionBlock.outputVariants!.krankenblatt!.fieldTexts = {
  prevention_other: answerText("Weiteres Thema: ", "prevention_other"),
};
preventionBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!.sonstiges = noOutput;
preventionBlock.outputVariants!.krankenblatt!.optionTexts!.__primary!.sonstiges = noOutput;

const immunizationStatuses: PracticeDocumentationFieldOptionInput[] = [
  { value: "aktuell_angegeben", label: "Impfstatus nach Angaben aktuell" },
  { value: "pruefbedarf", label: "Prüfbedarf festgehalten" },
  { value: "nicht_erhoben", label: "Nicht erhoben" },
];
const immunizationBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Impfstatus",
  blockType: "selection",
  options: immunizationStatuses.map((option) => ({ ...option, documentationText: option.label })),
}, {
  optionTexts: {
    __primary: optionTexts(immunizationStatuses, {
      aktuell_angegeben: "Sie haben angegeben, dass Ihr Impfstatus aktuell ist.",
      pruefbedarf: "Der Impfstatus soll noch geprüft werden.",
      nicht_erhoben: "Der Impfstatus wurde nicht erhoben.",
    }),
  },
}, {
  optionTexts: {
    __primary: optionTexts(immunizationStatuses, {
      aktuell_angegeben: "Impfstatus nach Angaben aktuell.",
      pruefbedarf: "Impfstatus-Prüfung offen.",
      nicht_erhoben: "Impfstatus nicht erhoben.",
    }),
  },
});

const healthResultOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "unauffaellig", label: "Unauffälliger Gesamteindruck" },
  { value: "auffaellig", label: "Auffälligkeit eingeordnet" },
  { value: "weiterer_abklaerungsbedarf", label: "Weiterer Abklärungsbedarf" },
];
const healthResultsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Einordnung der Untersuchungsergebnisse",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "result", label: "Einordnung", type: "select", required: true, options: healthResultOptions },
    {
      id: "context",
      label: "Für das weitere Vorgehen relevante Einordnung",
      type: "textarea",
      required: false,
      maxLength: 400,
      helperText: "Keine Laborwerte oder Diagnosen wiederholen; nur Einordnung oder Fragestellung festhalten.",
    },
  ],
}, repeatable({
  context: answerText("Für die nächsten Schritte wurde festgehalten: ", "context"),
}, {
  result: optionTexts(healthResultOptions, {
    unauffaellig: "Die Untersuchung war im Gesamteindruck unauffällig.",
    auffaellig: "Eine Auffälligkeit wurde eingeordnet.",
    weiterer_abklaerungsbedarf: "Ein weiterer Abklärungsbedarf wurde festgestellt.",
  }),
}), repeatable({
  context: answerText("Einordnung: ", "context"),
}, {
  result: optionTexts(healthResultOptions, {
    unauffaellig: "Gesamteindruck unauffällig.",
    auffaellig: "Auffälligkeit eingeordnet.",
    weiterer_abklaerungsbedarf: "Weiterer Abklärungsbedarf.",
  }),
}));

const coProviderRecipients: PracticeDocumentationFieldOptionInput[] = [
  { value: "facharzt", label: "Facharztpraxis" },
  { value: "pflegedienst", label: "Pflegedienst" },
  { value: "pflegeeinrichtung", label: "Pflegeeinrichtung" },
  { value: "heilmittelerbringer", label: "Heilmittelerbringer" },
  { value: "sonstige", label: "Sonstiger Mitbehandler" },
];
const coProviderReasonOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "neue_diagnose", label: "Neue Diagnose / Begleiterkrankung" },
  { value: "befundveraenderung", label: "Relevante Befundveränderung" },
  { value: "medikamentenaenderung", label: "Medikamentenänderung" },
  { value: "behandlungsstrategie", label: "Änderung der Behandlungsstrategie" },
  { value: "einschraenkung", label: "Neue Einschränkung / Vorsichtsmaßnahme" },
  { value: "sonstige", label: "Sonstige versorgungsrelevante Information" },
];
const coProviderChangeOptions: PracticeDocumentationFieldOptionInput[] = [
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
  { value: "sonstige", label: "Sonstige Unterlage" },
];
const coProviderConsiderationOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "therapieplan", label: "Aktuelles therapeutisches Vorgehen berücksichtigen" },
  { value: "funktion", label: "Funktionelle Einschränkungen berücksichtigen" },
  { value: "vorsicht", label: "Besprochene Vorsichtsmaßnahmen beachten" },
  { value: "kontrolle", label: "Vereinbarte Verlaufskontrolle berücksichtigen" },
  { value: "abstimmung", label: "Weiteres Vorgehen mit der Hausarztpraxis abstimmen" },
  { value: "sonstige", label: "Weitere Bitte" },
];
const coProviderActionOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "kontrolle_empfohlen", label: "Hausärztliche Kontrolle empfohlen" },
  { value: "kontrolle_vereinbart", label: "Hausärztliche Kontrolle vereinbart" },
  { value: "labor_veranlasst", label: "Laborkontrolle hausärztlich veranlasst" },
  { value: "medikationsplan_aktualisiert", label: "Medikationsplan aktualisiert" },
  { value: "versorgung_koordiniert", label: "Unterstützende Versorgung koordiniert" },
  { value: "sonstige", label: "Sonstige ergänzende Maßnahme" },
];
const coProviderBlock: PracticeDocumentationBlockInput = {
  title: "Mitbehandlerinformation (optional)",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "inform", label: "Mitbehandlerinformation ausdrücklich gewünscht", type: "checkbox", required: false },
    {
      id: "recipient",
      label: "Empfänger",
      type: "select",
      required: true,
      options: coProviderRecipients,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "recipient_specialty",
      label: "Fachrichtung",
      type: "select",
      required: true,
      options: specialties,
      showForFieldId: "recipient",
      showForOptionValues: ["facharzt"],
    },
    {
      id: "recipient_specialty_other",
      label: "Weitere Fachrichtung",
      type: "text",
      required: true,
      maxLength: 120,
      helperText: "Bitte Fachgebiet kurz ohne abschließenden Punkt angeben.",
      showForFieldId: "recipient_specialty",
      showForOptionValues: ["weitere"],
    },
    {
      id: "recipient_other",
      label: "Sonstiger Mitbehandler",
      type: "text",
      required: true,
      maxLength: 160,
      helperText: "Bitte Empfänger kurz ohne abschließenden Punkt benennen.",
      showForFieldId: "recipient",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "information_reason",
      label: "Anlass der Information",
      type: "multi_select",
      required: true,
      options: coProviderReasonOptions,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "information_reason_other",
      label: "Sonstiger Anlass",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte Anlass kurz ohne abschließenden Punkt angeben.",
      showForFieldId: "information_reason",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "relevant_changes",
      label: "Relevante Veränderungen für den Empfänger",
      type: "multi_select",
      required: false,
      options: coProviderChangeOptions,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "relevant_change_other",
      label: "Sonstige relevante Veränderung",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte konkrete Änderungen ohne abschließenden Punkt nennen.",
      showForFieldId: "relevant_changes",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "completed_actions",
      label: "Bereits erfolgte Maßnahmen (falls relevant)",
      type: "textarea",
      required: false,
      maxLength: 500,
      helperText: "Bitte nur tatsächlich erfolgte, für den Empfänger relevante Maßnahmen nennen.",
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "considerations",
      label: "Konkrete Bitte an den Mitbehandler",
      type: "multi_select",
      required: false,
      options: coProviderConsiderationOptions,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "consideration_other",
      label: "Sonstige Bitte",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte Frage oder Bitte kurz ohne abschließenden Punkt formulieren.",
      showForFieldId: "considerations",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "additional_actions",
      label: "Ergänzende bereits veranlasste oder vereinbarte Maßnahmen",
      type: "multi_select",
      required: false,
      options: coProviderActionOptions,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "additional_action_other",
      label: "Sonstige ergänzende Maßnahme",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte tatsächlich erfolgte oder vereinbarte Maßnahme ohne abschließenden Punkt nennen.",
      showForFieldId: "additional_actions",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "attachments",
      label: "Beigefügte PVS-Unterlagen (nur tatsächlich beigefügte auswählen)",
      type: "multi_select",
      required: false,
      options: coProviderAttachments,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "other_attachment",
      label: "Beigefügte sonstige Unterlage",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte beigefügte Unterlage ohne abschließenden Punkt benennen.",
      showForFieldId: "attachments",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "special_note",
      label: "Konkretes Anliegen an den Mitbehandler",
      type: "textarea",
      required: false,
      maxLength: 400,
      helperText: "Bitte konkrete Frage oder Bitte kurz formulieren.",
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
  ],
  outputVariants: {
    patientenbrief: variant({ outputMode: "none" }),
    krankenblatt: variant(repeatable({
      inform: {
        outputMode: "text",
        documentationSegments: [{
          kind: "conditional",
          fieldId: "inform",
          optionValue: "ja",
          segments: [{ kind: "text", text: "Mitbehandlerinformation gewünscht." }],
        }],
      },
      recipient: answerText("An: ", "recipient", "."),
      recipient_specialty: answerText("Fachgebiet: ", "recipient_specialty", "."),
      recipient_specialty_other: answerText("Fachrichtung: ", "recipient_specialty_other", "."),
      recipient_other: answerText("Mitbehandler: ", "recipient_other", "."),
      information_reason: noOutput,
      information_reason_other: noOutput,
      relevant_changes: noOutput,
      relevant_change_other: noOutput,
      completed_actions: noOutput,
      attachments: noOutput,
      other_attachment: noOutput,
      considerations: noOutput,
      consideration_other: noOutput,
      additional_actions: noOutput,
      additional_action_other: noOutput,
      special_note: noOutput,
    }, {
      relevant_changes: optionTexts(coProviderChangeOptions, {
        einordnung: "ärztliche Einordnung / Verlauf",
        therapie: "Therapieänderung",
        funktion: "funktionelle Einschränkung",
        vorsicht: "Einschränkung / Vorsichtsmaßnahme",
        unterstuetzung: "Unterstützungsbedarf",
        koordination: "Vorgehen abgestimmt",
        sonstige: "sonstige relevante Veränderung",
      }),
      attachments: optionTexts(coProviderAttachments, {
        medikationsplan: "aktueller Medikationsplan",
        facharztbefund: "Facharztbefund",
        entlassungsbericht: "Entlassungsbericht",
        laborbefund: "Laborbefund",
        sonstige: "sonstige Unterlage",
      }),
      considerations: optionTexts(coProviderConsiderationOptions, {
        therapieplan: "das aktuelle therapeutische Vorgehen berücksichtigen",
        funktion: "funktionelle Einschränkungen berücksichtigen",
        vorsicht: "besprochene Vorsichtsmaßnahmen beachten",
        kontrolle: "die vereinbarte Verlaufskontrolle berücksichtigen",
        abstimmung: "das weitere Vorgehen mit der Hausarztpraxis abstimmen",
        sonstige: "eine weitere Bitte berücksichtigen",
      }),
      additional_actions: optionTexts(coProviderActionOptions, {
        kontrolle_empfohlen: "hausärztliche Kontrolle empfohlen",
        kontrolle_vereinbart: "hausärztliche Kontrolle vereinbart",
        labor_veranlasst: "Laborkontrolle hausärztlich veranlasst",
        medikationsplan_aktualisiert: "Medikationsplan aktualisiert",
        versorgung_koordiniert: "unterstützende Versorgung koordiniert",
        sonstige: "weitere ergänzende Maßnahme",
      }),
    })),
    facharztbrief: variant(repeatable({
      inform: noOutput,
      recipient: answerText("Adressat: ", "recipient", "."),
      recipient_specialty: answerText("Fachrichtung: ", "recipient_specialty", "."),
      recipient_specialty_other: answerText("Fachrichtung: ", "recipient_specialty_other", "."),
      recipient_other: answerText("Mitbehandler: ", "recipient_other", "."),
      information_reason: answerText("Anlass: ", "information_reason", "."),
      information_reason_other: answerText("Anlass: ", "information_reason_other", "."),
      relevant_changes: selectedListOutput("relevant_changes", "Relevante Änderungen: ", "."),
      relevant_change_other: answerText("Weitere relevante Änderung: ", "relevant_change_other", "."),
      completed_actions: answerText("Bereits erfolgt: ", "completed_actions"),
      attachments: selectedListOutput("attachments", "Beigefügt: ", "."),
      other_attachment: answerText("Beigefügt: ", "other_attachment", "."),
      considerations: selectedListOutput("considerations", "Bitte an den Mitbehandler: ", "."),
      consideration_other: answerText("Weitere Bitte: ", "consideration_other", "."),
      additional_actions: selectedListOutput("additional_actions", "Weitere Maßnahmen: ", "."),
      additional_action_other: answerText("Weitere Maßnahme: ", "additional_action_other", "."),
      special_note: answerText("Konkretes Anliegen: ", "special_note"),
    }, {
      relevant_changes: optionTexts(coProviderChangeOptions, {
        einordnung: "ärztliche Einordnung / Verlauf",
        therapie: "therapeutisches Vorgehen",
        funktion: "funktionelle Einschränkung",
        vorsicht: "Einschränkung / Vorsichtsmaßnahme",
        unterstuetzung: "Unterstützungs- oder Pflegebedarf",
        koordination: "abgestimmtes weiteres Vorgehen",
        sonstige: "sonstige relevante Veränderung",
      }),
      attachments: optionTexts(coProviderAttachments, {
        medikationsplan: "aktueller Medikationsplan",
        facharztbefund: "Facharztbefund",
        entlassungsbericht: "Entlassungsbericht",
        laborbefund: "Laborbefund",
        sonstige: "sonstige Unterlage",
      }),
      considerations: optionTexts(coProviderConsiderationOptions, {
        therapieplan: "das aktuelle therapeutische Vorgehen berücksichtigen",
        funktion: "funktionelle Einschränkungen berücksichtigen",
        vorsicht: "besprochene Vorsichtsmaßnahmen beachten",
        kontrolle: "die vereinbarte Verlaufskontrolle berücksichtigen",
        abstimmung: "das weitere Vorgehen mit der Hausarztpraxis abstimmen",
        sonstige: "eine weitere Bitte berücksichtigen",
      }),
      additional_actions: optionTexts(coProviderActionOptions, {
        kontrolle_empfohlen: "hausärztliche Kontrolle empfohlen",
        kontrolle_vereinbart: "hausärztliche Kontrolle vereinbart",
        labor_veranlasst: "Laborkontrolle hausärztlich veranlasst",
        medikationsplan_aktualisiert: "Medikationsplan aktualisiert",
        versorgung_koordiniert: "unterstützende Versorgung koordiniert",
        sonstige: "weitere ergänzende Maßnahme",
      }),
    }), "Für die weitere Mitbehandlung informieren wir Sie über folgende Punkte:"),
  },
};

const blocks: FindingReviewStandardBlock[] = [
  { key: "findings", section: 1, input: findingBlock },
  { key: "patient-view", section: 1, input: patientViewBlock },
  { key: "functional-limitations", section: 1, input: functionalLimitationsBlock },
  { key: "patient-concerns", section: 1, input: patientConcernsBlock },
  { key: "counseling", section: 2, input: counselingBlock },
  { key: "understanding", section: 2, input: understandingBlock },
  { key: "therapy-goals", section: 2, input: therapyGoalsBlock },
  { key: "measures", section: 2, input: measureBlock },
  { key: "controls", section: 3, input: controlBlock },
  { key: "safety-net", section: 3, input: safetyNetBlock },
  { key: "co-provider", section: 3, input: coProviderBlock },
  { key: "care-situation", section: 1, input: careSituationBlock },
  { key: "specialist-care", section: 1, input: specialistCareBlock },
  { key: "care-organization", section: 3, input: careOrganizationBlock },
  { key: "plan-agreements", section: 3, input: planAgreementsBlock },
  { key: "health-history", section: 1, input: healthHistoryBlock },
  { key: "risk-factors", section: 1, input: riskFactorsBlock },
  { key: "prevention", section: 2, input: preventionBlock },
  { key: "immunization", section: 2, input: immunizationBlock },
  { key: "health-results", section: 1, input: healthResultsBlock },
];

export const FINDING_REVIEW_STANDARD_BLOCKS: readonly FindingReviewStandardBlock[] = blocks;

export const FINDING_REVIEW_STANDARD_TEMPLATES: readonly FindingReviewStandardTemplate[] = [
  {
    key: FINDING_REVIEW_STANDARD_KEY,
    name: FINDING_REVIEW_STANDARD_NAME,
    sections: [
      ["findings", "patient-view", "functional-limitations", "patient-concerns"],
      ["counseling", "understanding", "therapy-goals", "measures"],
      ["controls", "safety-net", "co-provider"],
    ],
  },
  {
    key: PERSONAL_CARE_PLAN_STANDARD_KEY,
    name: PERSONAL_CARE_PLAN_STANDARD_NAME,
    sections: [
      ["care-situation", "specialist-care", "patient-view", "functional-limitations", "patient-concerns"],
      ["counseling", "understanding", "therapy-goals", "measures"],
      ["care-organization", "plan-agreements", "controls", "safety-net", "co-provider"],
    ],
  },
  {
    key: HEALTH_CHECK_STANDARD_KEY,
    name: HEALTH_CHECK_STANDARD_NAME,
    sections: [
      ["health-history", "risk-factors", "health-results", "patient-view", "functional-limitations", "patient-concerns"],
      ["counseling", "understanding", "therapy-goals", "prevention", "immunization", "measures"],
      ["controls", "safety-net", "co-provider"],
    ],
  },
];

const packageBlockKeys = new Set(blocks.map(({ key }) => key));
if (FINDING_REVIEW_STANDARD_TEMPLATES.some((template) =>
  template.sections.flat().some((key) => !packageBlockKeys.has(key)),
)) {
  throw new Error("Die zentrale Standardvorlage verweist auf einen unbekannten Baustein.");
}

export function getFindingReviewStandardTemplateId(practiceId: string): string {
  return `standard_${FINDING_REVIEW_STANDARD_KEY}_${practiceId}`;
}

export function getFindingReviewStandardBlockId(practiceId: string, blockKey: string): string {
  return `standard_${FINDING_REVIEW_STANDARD_KEY}_${practiceId}_${blockKey.replace(/-/g, "_")}`;
}

export function getFindingReviewStandardTemplatePackageId(
  practiceId: string,
  templateKey: string,
): string {
  if (templateKey === FINDING_REVIEW_STANDARD_KEY) return getFindingReviewStandardTemplateId(practiceId);
  return `standard_${templateKey}_${practiceId}`;
}

export function isFindingReviewStandardTemplateId(id: string, practiceId: string): boolean {
  return FINDING_REVIEW_STANDARD_TEMPLATES.some((template) =>
    getFindingReviewStandardTemplatePackageId(practiceId, template.key) === id,
  );
}

export function isFindingReviewStandardTemplateName(name: string): boolean {
  return FINDING_REVIEW_STANDARD_TEMPLATES.some((template) => template.name === name);
}

export function getFindingReviewStandardTemplatePlacements(
  practiceId: string,
  template: FindingReviewStandardTemplate,
): Array<{ blockId: string; section: 1 | 2 | 3; order: number }> {
  return template.sections.flatMap((keys, sectionIndex) => keys.map((key, order) => ({
    blockId: getFindingReviewStandardBlockId(practiceId, key),
    section: (sectionIndex + 1) as 1 | 2 | 3,
    order,
  })));
}
