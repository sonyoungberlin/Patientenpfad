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
    specialty: answerText("Die Fachrichtung ist ", "specialty", "."),
    specialty_other: answerText("Die Fachrichtung ist ", "specialty_other", "."),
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
  "Liebe Patientin, lieber Patient,\n\nwir haben den Befund gemeinsam besprochen und eingeordnet. Hier finden Sie die wichtigsten Inhalte unseres Gesprächs.",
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
      beschwerdefrei: "Sie sind beschwerdefrei.",
      gebessert: "Ihre Beschwerden haben sich gebessert.",
      unveraendert: "Ihre Beschwerden sind unverändert.",
      zunehmend: "Ihre Beschwerden haben zugenommen.",
      neu: "Es sind neue Beschwerden aufgetreten.",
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
  "Ihre funktionellen Einschränkungen betreffen:",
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
  functional_limitation_other: answerText("Eine weitere Einschränkung betrifft: ", "functional_limitation_other", "."),
};
functionalLimitationsBlock.outputVariants!.patientenbrief!.documentationSegments = [
  { kind: "text", text: "Sie erleben Einschränkungen bei " },
  { kind: "selectedOptionList", fieldId: "__primary" },
  { kind: "text", text: "." },
];
functionalLimitationsBlock.outputVariants!.patientenbrief!.optionTexts!.__primary = optionTexts(functionalLimitations, {
  belastbarkeit: "Ihrer Belastbarkeit",
  mobilitaet: "Ihrer Mobilität",
  alltag: "Ihren Alltagsaktivitäten",
  teilhabe: "Ihrer beruflichen oder sozialen Teilhabe",
});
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

const patientConcernOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "befund", label: "Befund oder Diagnose" },
  { value: "verlauf", label: "Verlauf oder Prognose" },
  { value: "behandlung", label: "Behandlung oder Medikamente" },
  { value: "risiken", label: "Risiken oder Nebenwirkungen" },
  { value: "alltag", label: "Alltag, Beruf oder Belastbarkeit" },
  { value: "versorgung", label: "Versorgung oder Organisation" },
  { value: "unterstuetzung", label: "Unterstützung durch Angehörige" },
  { value: "sonstiges", label: "Sonstiges" },
];

const patientConcernsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Sorgen und offene Anliegen",
  blockType: "list",
  options: patientConcernOptions.map((option) => ({ ...option, documentationText: option.label })),
  additionalFields: [{
    id: "concern_other",
    label: "Sonstiges Anliegen",
    type: "text",
    required: true,
    maxLength: 240,
    showForOptionValues: ["sonstiges"],
  }],
}, {
  documentationSegments: [
    { kind: "text", text: "Im Gespräch waren Ihnen folgende Themen wichtig: " },
    { kind: "selectedOptionList", fieldId: "__primary" },
    { kind: "text", text: "." },
  ],
  optionTexts: { __primary: optionTexts(patientConcernOptions, Object.fromEntries(patientConcernOptions.map(({ value, label }) => [value, label]))) },
  fieldTexts: { concern_other: answerText("Außerdem: ", "concern_other", ".") },
}, {
  documentationSegments: [
    { kind: "text", text: "Anliegen: " },
    { kind: "selectedOptionList", fieldId: "__primary" },
    { kind: "text", text: "." },
  ],
  optionTexts: { __primary: optionTexts(patientConcernOptions, Object.fromEntries(patientConcernOptions.map(({ value, label }) => [value, label]))) },
  fieldTexts: { concern_other: answerText("Sonstiges: ", "concern_other") },
});
for (const outputVariant of [patientConcernsBlock.outputVariants!.patientenbrief!, patientConcernsBlock.outputVariants!.krankenblatt!]) {
  outputVariant.optionTexts!.__primary!.sonstiges = noOutput;
}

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
counselingBlock.outputVariants!.patientenbrief!.documentationSegments = [
  { kind: "text", text: "Wir haben über " },
  { kind: "selectedOptionList", fieldId: "__primary" },
  { kind: "text", text: " gesprochen." },
];
counselingBlock.outputVariants!.krankenblatt!.optionTexts!.__primary = optionTexts(counselingTopics, {
  befundbedeutung: "Befundbedeutung",
  krankheitsbild: "Krankheitsbild",
  prognose: "mögliche Prognose",
  gesundheitliche_risiken: "Risiken",
  behandlungsmoeglichkeiten: "Behandlungsmöglichkeiten",
  folgen_ohne_behandlung: "Folgen ohne Behandlung",
});

const understandingOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "verstanden", label: "Verständnis ausdrücklich bestätigt" },
  { value: "unsicher", label: "Nein oder noch unsicher" },
  { value: "nicht_beurteilbar", label: "Nicht erfragt oder nicht beurteilbar" },
];

const understandingBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Verständnis und weiterer Erklärungsbedarf",
  blockType: "selection",
  options: understandingOptions.map((option) => ({ ...option, documentationText: option.label })),
  additionalFields: [{
    id: "understanding_details",
    label: "Welche Frage bleibt offen? (individuelle Ergänzung)",
    type: "text",
    required: false,
    maxLength: 240,
    showForOptionValues: ["unsicher"],
  }],
}, {
  optionTexts: {
    __primary: optionTexts(understandingOptions, {
      verstanden: "Sie haben ausdrücklich bestätigt, die besprochenen Inhalte verstanden zu haben.",
      unsicher: "Bei einigen Punkten waren Sie noch unsicher oder hatten weiteren Erklärungsbedarf.",
      nicht_beurteilbar: "Ob die besprochenen Inhalte verstanden wurden, konnte nicht beurteilt werden.",
    }),
  },
  fieldTexts: { understanding_details: answerText("Noch offen ist: ", "understanding_details") },
}, {
  optionTexts: {
    __primary: optionTexts(understandingOptions, {
      verstanden: "Verständnis bestätigt.",
      unsicher: "Verständnis noch unsicher.",
      nicht_beurteilbar: "Nicht erfragt oder nicht beurteilbar.",
    }),
  },
  fieldTexts: { understanding_details: answerText("Offene Frage: ", "understanding_details") },
});

const therapyGoalOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "beschwerden_lindern", label: "Beschwerden lindern" },
  { value: "alltag_bewaeltigen", label: "Alltag besser bewältigen" },
  { value: "selbststaendigkeit", label: "Selbstständigkeit erhalten oder wiedergewinnen" },
  { value: "verschlechterung_verhindern", label: "Verschlechterung verhindern" },
  { value: "erkrankung_kontrollieren", label: "Erkrankung besser kontrollieren" },
  { value: "behandlung_vereinfachen", label: "Behandlung vereinfachen oder besser vertragen" },
  { value: "sonstiges", label: "Sonstiges" },
];

const therapyGoalsBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Individuelle Therapieziele",
  blockType: "list",
  text: "Was möchte die Patientin oder der Patient durch die Behandlung vor allem erreichen?",
  options: therapyGoalOptions.map((option) => ({ ...option, documentationText: option.label })),
  additionalFields: [{
    id: "goal_other",
    label: "Eigenes Ziel",
    type: "text",
    required: true,
    maxLength: 240,
    showForOptionValues: ["sonstiges"],
  }],
}, {
  documentationSegments: [
    { kind: "text", text: "Sie möchten vor allem " },
    { kind: "selectedOptionList", fieldId: "__primary" },
    { kind: "text", text: "." },
  ],
  optionTexts: { __primary: optionTexts(therapyGoalOptions, {
    beschwerden_lindern: "Ihre Beschwerden lindern",
    alltag_bewaeltigen: "Ihren Alltag besser bewältigen",
    selbststaendigkeit: "Ihre Selbstständigkeit erhalten oder wiedergewinnen",
    verschlechterung_verhindern: "einer Verschlechterung vorbeugen",
    erkrankung_kontrollieren: "Ihre Erkrankung besser kontrollieren",
    behandlung_vereinfachen: "Ihre Behandlung vereinfachen oder besser vertragen",
  }) },
  fieldTexts: { goal_other: answerText("Außerdem ist Ihnen wichtig: ", "goal_other", ".") },
}, {
  documentationSegments: [
    { kind: "text", text: "Therapieziele: " },
    { kind: "selectedOptionList", fieldId: "__primary" },
    { kind: "text", text: "." },
  ],
  optionTexts: { __primary: optionTexts(therapyGoalOptions, Object.fromEntries(therapyGoalOptions.map(({ value, label }) => [value, label]))) },
  fieldTexts: { goal_other: answerText("Eigenes Ziel: ", "goal_other") },
});
for (const outputVariant of [therapyGoalsBlock.outputVariants!.patientenbrief!, therapyGoalsBlock.outputVariants!.krankenblatt!]) {
  outputVariant.optionTexts!.__primary!.sonstiges = noOutput;
}

const measureTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "hausarztkontrolle", label: "Hausärztliche Kontrolle" },
  { value: "labor", label: "Laborkontrolle" },
  { value: "bildgebung", label: "Untersuchung oder Bildgebung" },
  { value: "wiedervorstellung_bedarf", label: "Hausärztliche Wiedervorstellung bei Bedarf" },
  { value: "plan_aktualisierung", label: "Versorgungsplan aktualisieren" },
  { value: "facharzt_erst", label: "Fachärztliche Erstabklärung: Praxis finden" },
  { value: "facharzt_erst_vereinbart", label: "Fachärztliche Erstabklärung: Ersttermin vereinbart" },
  { value: "facharzt_erst_wahrnehmen", label: "Fachärztliche Erstabklärung: Termin wahrnehmen" },
  { value: "facharzt_wiedervorstellung", label: "Fachärztliche Wiedervorstellung vereinbaren" },
  { value: "facharzt_wiedervorstellung_vereinbart", label: "Fachärztliche Wiedervorstellung: Termin vereinbart" },
  { value: "facharzt_wiedervorstellung_wahrnehmen", label: "Fachärztliche Wiedervorstellung: Termin wahrnehmen" },
  { value: "facharztkontrolle_vereinbaren", label: "Fachärztliche Verlaufskontrolle vereinbaren" },
  { value: "facharztkontrolle_wahrnehmen", label: "Fachärztlichen Kontrolltermin wahrnehmen" },
  { value: "facharzt_fortfuehren", label: "Bestehende fachärztliche Betreuung fortführen" },
  { value: "facharzt_anpassen", label: "Bestehende fachärztliche Betreuung anpassen" },
  { value: "medikament", label: "Medikamentöse Behandlung" },
  { value: "heilmittel", label: "Heilmittelbehandlung" },
  { value: "rehabilitation", label: "Rehabilitation" },
  { value: "hilfsmittel", label: "Hilfsmittelversorgung" },
  { value: "lebensstil", label: "Lebensstiländerung" },
  { value: "diga", label: "DiGA oder digitales Gesundheitsangebot" },
  { value: "ernaehrungsberatung", label: "Ernährungsberatung" },
  { value: "rehasport", label: "Rehasport" },
  { value: "praeventionskurs", label: "Präventionskurs" },
  { value: "selbsthilfe", label: "Selbsthilfeangebot" },
  { value: "sozialberatung", label: "Sozialberatung" },
  { value: "sonstige_unterstuetzung", label: "Sonstiges Unterstützungsangebot" },
  { value: "sonstiges", label: "Sonstige Maßnahme" },
];

const decisionOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "einverstanden", label: "Einverstanden" },
  { value: "teilweise", label: "Teilweise einverstanden" },
  { value: "unentschlossen", label: "Unentschlossen" },
  { value: "bedenkzeit", label: "Bedenkzeit gewünscht" },
  { value: "abgelehnt", label: "Abgelehnt" },
];

const diagnosticStatusOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "noch_nicht_veranlasst", label: "Noch nicht veranlasst" },
  { value: "anforderung_gestellt", label: "Anforderung gestellt" },
  { value: "termin_vereinbart", label: "Termin vereinbart" },
  { value: "durchgefuehrt", label: "Durchgeführt" },
];

const medicationStatusOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "noch_nicht_geaendert", label: "Noch nicht geändert" },
  { value: "verordnet", label: "Verordnet" },
  { value: "umsetzung_begonnen", label: "Änderung begonnen" },
  { value: "unveraendert_fortgefuehrt", label: "Unverändert fortgeführt" },
  { value: "abgesetzt", label: "Abgesetzt" },
];

const serviceStatusOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "noch_nicht_angefragt", label: "Noch nicht angefragt" },
  { value: "anfrage_gestellt", label: "Anfrage oder Verordnung gestellt" },
  { value: "beginn_vereinbart", label: "Beginn oder Versorgung vereinbart" },
  { value: "begonnen", label: "Begonnen oder laufend" },
  { value: "abgeschlossen", label: "Abgeschlossen" },
];

const lifestyleStatusOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "noch_nicht_begonnen", label: "Noch nicht begonnen" },
  { value: "umsetzung_begonnen", label: "Umsetzung begonnen" },
  { value: "wird_fortgefuehrt", label: "Wird fortgeführt" },
];

const responsibilityOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "patient", label: "Patientin / Patient" },
  { value: "angehoerige", label: "Angehörige / Bezugsperson" },
  { value: "hausarztpraxis", label: "Hausarztpraxis" },
  { value: "facharzt", label: "Facharztpraxis / Leistungserbringer" },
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

const barriers: PracticeDocumentationFieldOptionInput[] = [
  { value: "organisatorisch", label: "Organisatorisch" },
  { value: "zeitlich", label: "Zeitlich" },
  { value: "finanziell", label: "Finanziell" },
  { value: "sprachlich", label: "Sprachlich" },
  { value: "persoenliche_bedenken", label: "Persönliche Bedenken" },
  { value: "sonstige_hindernisse", label: "Sonstige Hindernisse" },
];

const measureFields = [
  { id: "measure_type", label: "Maßnahme oder nächster Schritt", type: "select", required: true, options: measureTypes },
  {
    id: "specialty",
    label: "Fachrichtung",
    type: "select",
    required: true,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt_erst", "facharzt_erst_vereinbart", "facharzt_erst_wahrnehmen", "facharzt_wiedervorstellung", "facharzt_wiedervorstellung_vereinbart", "facharzt_wiedervorstellung_wahrnehmen", "facharzt_fortfuehren", "facharzt_anpassen"],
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
    id: "specialist_urgency",
    label: "Dringlichkeit der fachärztlichen Vorstellung",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["facharzt_erst", "facharzt_erst_vereinbart", "facharzt_erst_wahrnehmen", "facharzt_wiedervorstellung", "facharzt_wiedervorstellung_vereinbart", "facharzt_wiedervorstellung_wahrnehmen", "facharzt_fortfuehren", "facharzt_anpassen"],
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
  { id: "recommended", label: "Ärztlich empfohlen", type: "checkbox", required: false },
  { id: "patient_decision", label: "Patientenentscheidung", type: "select", required: false, options: decisionOptions },
  {
    id: "barriers",
    label: "Umsetzungshindernisse",
    type: "multi_select",
    required: false,
    options: barriers,
  },
  { id: "diagnostic_status", label: "Tatsächlicher Stand der Kontrolle oder Untersuchung", type: "select", required: false, showForFieldId: "measure_type", showForOptionValues: ["hausarztkontrolle", "labor", "bildgebung", "wiedervorstellung_bedarf", "plan_aktualisierung"], options: diagnosticStatusOptions },
  { id: "medication_status", label: "Tatsächlicher Stand der Medikamentenänderung", type: "select", required: false, showForFieldId: "measure_type", showForOptionValues: ["medikament"], options: medicationStatusOptions },
  { id: "service_status", label: "Tatsächlicher Stand der Versorgung", type: "select", required: false, showForFieldId: "measure_type", showForOptionValues: ["heilmittel", "rehabilitation", "hilfsmittel", "diga", "ernaehrungsberatung", "rehasport", "praeventionskurs", "selbsthilfe", "sozialberatung", "sonstige_unterstuetzung"], options: serviceStatusOptions },
  { id: "lifestyle_status", label: "Tatsächlicher Stand der Veränderung", type: "select", required: false, showForFieldId: "measure_type", showForOptionValues: ["lebensstil"], options: lifestyleStatusOptions },
  {
    id: "responsible_party",
    label: "Zuständigkeit",
    type: "multi_select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: measureTypes.map(({ value }) => value),
    options: responsibilityOptions,
  },
  {
    id: "timeframe",
    label: "Zeitrahmen",
    type: "select",
    required: false,
    showForFieldId: "measure_type",
    showForOptionValues: ["hausarztkontrolle", "labor", "bildgebung", "wiedervorstellung_bedarf", "plan_aktualisierung", "facharzt_erst", "facharzt_erst_vereinbart", "facharzt_erst_wahrnehmen", "facharzt_wiedervorstellung", "facharzt_wiedervorstellung_vereinbart", "facharzt_wiedervorstellung_wahrnehmen", "facharztkontrolle_vereinbaren", "facharztkontrolle_wahrnehmen", "facharzt_fortfuehren", "facharzt_anpassen", "heilmittel", "rehabilitation", "hilfsmittel", "diga", "ernaehrungsberatung", "rehasport", "praeventionskurs", "selbsthilfe", "sozialberatung", "sonstige_unterstuetzung", "sonstiges"],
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
  hausarztkontrolle: "Eine hausärztliche Kontrolle wurde als nächster Schritt besprochen.",
  labor: "Eine Laborkontrolle wurde als nächster Schritt besprochen.",
  bildgebung: "Eine Untersuchung oder Bildgebung wurde als nächster Schritt besprochen.",
  wiedervorstellung_bedarf: "Eine hausärztliche Wiedervorstellung bei Bedarf wurde besprochen.",
  plan_aktualisierung: "Eine Aktualisierung des Versorgungsplans wurde besprochen.",
  facharzt_erst: "Eine Praxis für die fachärztliche Erstabklärung soll gefunden werden.",
  facharzt_erst_vereinbart: "Ein Ersttermin zur fachärztlichen Abklärung wurde vereinbart.",
  facharzt_erst_wahrnehmen: "Ein vereinbarter Ersttermin zur fachärztlichen Abklärung soll wahrgenommen werden.",
  facharzt_wiedervorstellung: "Eine fachärztliche Wiedervorstellung soll vereinbart werden.",
  facharzt_wiedervorstellung_vereinbart: "Eine fachärztliche Wiedervorstellung wurde vereinbart.",
  facharzt_wiedervorstellung_wahrnehmen: "Ein vereinbarter fachärztlicher Wiedervorstellungstermin soll wahrgenommen werden.",
  facharztkontrolle_vereinbaren: "Eine fachärztliche Verlaufskontrolle soll vereinbart werden.",
  facharztkontrolle_wahrnehmen: "Ein fachärztlicher Kontrolltermin soll wahrgenommen werden.",
  facharzt_fortfuehren: "Die bestehende fachärztliche Betreuung soll fortgeführt werden.",
  facharzt_anpassen: "Die bestehende fachärztliche Betreuung soll angepasst werden.",
  medikament: "Eine medikamentöse Behandlung wurde besprochen.",
  heilmittel: "Eine Heilmittelbehandlung wurde besprochen.",
  rehabilitation: "Eine Rehabilitation wurde besprochen.",
  hilfsmittel: "Eine Hilfsmittelversorgung wurde besprochen.",
  lebensstil: "Eine Lebensstiländerung wurde besprochen.",
  diga: "Ein digitales Gesundheitsangebot (DiGA) wurde besprochen.",
  ernaehrungsberatung: "Eine Ernährungsberatung wurde besprochen.",
  rehasport: "Rehasport wurde besprochen.",
  praeventionskurs: "Ein Präventionskurs wurde besprochen.",
  selbsthilfe: "Ein Selbsthilfeangebot wurde besprochen.",
  sozialberatung: "Eine Sozialberatung wurde besprochen.",
  sonstige_unterstuetzung: "Ein weiteres Unterstützungsangebot wurde besprochen.",
  sonstiges: "Eine weitere Maßnahme wurde besprochen.",
};

function measureVariant(kind: "patientenbrief" | "krankenblatt"): PracticeDocumentationOutputVariantInput {
  const patient = kind === "patientenbrief";
  const changeOptions = measureFields.find(({ id }) => id === "medication_change")!.options!;
  const refusalTopics = measureFields.find(({ id }) => id === "refusal_topics")!.options!;
  const statusFields = measureFields.filter(({ id }) => id?.endsWith("_status"));
  const optionMap: Record<string, Record<string, PracticeDocumentationVariantOutputTextInput>> = {
    measure_type: optionTexts(measureTypes, patient ? measurePatientPhrases : Object.fromEntries(measureTypes.map(({ value, label }) => [
      value,
      label.endsWith(":") ? `${label.slice(0, -1)}.` : `${label}.`,
    ]))),
    patient_decision: optionTexts(decisionOptions, patient ? {
        einverstanden: "Sie stimmen diesem Vorschlag zu.",
        teilweise: "Sie stimmen diesem Vorschlag teilweise zu.",
      unentschlossen: "Sie sind noch unentschlossen.",
        bedenkzeit: "Sie möchten sich noch Bedenkzeit nehmen.",
        abgelehnt: "Sie haben diesen Vorschlag abgelehnt.",
    } : {
      einverstanden: "Entscheidung: zugestimmt.",
      teilweise: "Entscheidung: teilweise zugestimmt.",
      unentschlossen: "Entscheidung: unentschlossen.",
      bedenkzeit: "Entscheidung: Bedenkzeit gewünscht.",
      abgelehnt: "Entscheidung: abgelehnt.",
    }),
    medication_change: optionTexts(changeOptions, Object.fromEntries(changeOptions.map(({ value, label }) => [
      value,
      patient ? ({
        unveraendert: "Dabei ging es um die unveränderte Fortführung.",
        neueinstellung: "Dabei ging es um eine Neueinstellung.",
        dosisanpassung: "Dabei ging es um eine Dosisanpassung.",
        umstellung: "Dabei ging es um eine Umstellung.",
        absetzen: "Dabei ging es um ein Absetzen.",
        einnahme_besprochen: "Dabei ging es um die Einnahme.",
      }[value] ?? label) : ({
        unveraendert: "Unverändert.",
        neueinstellung: "Neueinstellung.",
        dosisanpassung: "Dosisanpassung.",
        umstellung: "Umstellung.",
        absetzen: "Absetzen.",
        einnahme_besprochen: "Einnahme besprochen.",
      }[value] ?? label),
    ]))),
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
      rauchstopp: patient ? "mit dem Rauchen aufhören" : "Rauchstopp",
      ernaehrung: patient ? "die Ernährung verändern" : "Ernährung",
      bewegung: patient ? "mehr Bewegung in den Alltag bringen" : "Bewegung",
      gewichtsreduktion: patient ? "Gewicht reduzieren" : "Gewichtsreduktion",
      alkoholreduktion: patient ? "weniger Alkohol trinken" : "Alkoholreduktion",
    }),
    readiness: optionTexts(readinessOptions, patient ? {
      bereit: "Sie sind bereit, diese Veränderung anzugehen.",
      unsicher: "Sie sind noch unsicher.",
      derzeit_nicht_bereit: "Sie möchten diese Veränderung derzeit nicht angehen.",
    } : {
      bereit: "Bereit.",
      unsicher: "Unsicher.",
      derzeit_nicht_bereit: "Derzeit nicht bereit.",
    }),
    barriers: optionTexts(barriers, {
      organisatorisch: patient ? "organisatorische Hürden" : "organisatorisch",
      zeitlich: patient ? "zeitliche Hürden" : "zeitlich",
      finanziell: patient ? "Kosten" : "finanziell",
      sprachlich: patient ? "Verständigung" : "sprachlich",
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
    responsible_party: optionTexts(responsibilityOptions, {
      patient: patient ? "Sie" : "Patientin oder Patient",
      angehoerige: patient ? "Ihre Angehörigen oder Bezugspersonen" : "Angehörige oder Bezugsperson",
      hausarztpraxis: patient ? "die Hausarztpraxis" : "Hausarztpraxis",
      facharzt: patient ? "die Facharztpraxis oder der Leistungserbringer" : "Facharztpraxis oder Leistungserbringer",
    }),
    timeframe: optionTexts(timeframeOptions, Object.fromEntries(timeframeOptions.map(({ value, label }) => [
      value,
      patient ? ({
        sofort: "Der nächste Schritt ist sofort vorgesehen.",
        eine_woche: "Der nächste Schritt ist innerhalb einer Woche vorgesehen.",
        zwei_wochen: "Der nächste Schritt ist innerhalb von zwei Wochen vorgesehen.",
        vier_wochen: "Der nächste Schritt ist innerhalb von vier Wochen vorgesehen.",
        drei_monate: "Der nächste Schritt ist innerhalb von drei Monaten vorgesehen.",
        sechs_monate: "Der nächste Schritt ist innerhalb von sechs Monaten vorgesehen.",
        individuell: "Ein individueller Zeitraum ist vereinbart.",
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
  const patientStatusPhrases: Record<string, Record<string, string>> = {
    diagnostic_status: {
      noch_nicht_veranlasst: "Der Schritt ist noch nicht veranlasst.",
      anforderung_gestellt: "Die Anforderung wurde gestellt.",
      termin_vereinbart: "Ein Termin ist vereinbart.",
      durchgefuehrt: "Die Untersuchung wurde durchgeführt.",
    },
    medication_status: {
      noch_nicht_geaendert: "Die Änderung ist noch nicht umgesetzt.",
      verordnet: "Die Änderung wurde verordnet.",
      umsetzung_begonnen: "Die Änderung wurde begonnen.",
      unveraendert_fortgefuehrt: "Die Behandlung wird unverändert fortgeführt.",
      abgesetzt: "Das Medikament wurde abgesetzt.",
    },
    service_status: {
      noch_nicht_angefragt: "Eine Anfrage oder Verordnung wurde bislang noch nicht gestellt.",
      anfrage_gestellt: "Eine Anfrage oder Verordnung wurde gestellt.",
      beginn_vereinbart: "Der Beginn oder die Versorgung wurde vereinbart.",
      begonnen: "Die Versorgung hat begonnen oder läuft bereits.",
      abgeschlossen: "Die Versorgung ist abgeschlossen.",
    },
    lifestyle_status: {
      noch_nicht_begonnen: "Die Veränderung hat noch nicht begonnen.",
      umsetzung_begonnen: "Sie haben mit der Veränderung begonnen.",
      wird_fortgefuehrt: "Sie führen die Veränderung fort.",
    },
  };
  const chartStatusPhrases: Record<string, Record<string, string>> = {
    diagnostic_status: {
      noch_nicht_veranlasst: "Noch nicht veranlasst.",
      anforderung_gestellt: "Anforderung gestellt.",
      termin_vereinbart: "Termin vereinbart.",
      durchgefuehrt: "Durchgeführt.",
    },
    medication_status: {
      noch_nicht_geaendert: "Noch nicht geändert.",
      verordnet: "Verordnet.",
      umsetzung_begonnen: "Änderung begonnen.",
      unveraendert_fortgefuehrt: "Unverändert fortgeführt.",
      abgesetzt: "Abgesetzt.",
    },
    service_status: {
      noch_nicht_angefragt: "Noch nicht angefragt.",
      anfrage_gestellt: "Anfrage oder Verordnung gestellt.",
      beginn_vereinbart: "Beginn oder Versorgung vereinbart.",
      begonnen: "Begonnen oder laufend.",
      abgeschlossen: "Abgeschlossen.",
    },
    lifestyle_status: {
      noch_nicht_begonnen: "Noch nicht begonnen.",
      umsetzung_begonnen: "Umsetzung begonnen.",
      wird_fortgefuehrt: "Wird fortgeführt.",
    },
  };
  for (const field of statusFields) {
    optionMap[field.id!] = optionTexts(
      field.options!,
      (patient ? patientStatusPhrases[field.id!] : chartStatusPhrases[field.id!]) ?? {},
    );
  }

  const fieldTexts: Record<string, PracticeDocumentationVariantOutputTextInput> = {
    ...(patient ? {} : { specialty: answerText("Fachrichtung: ", "specialty", ".") }),
    specialty_other: answerText(patient ? "Die weitere fachärztliche Betreuung ist in der Fachrichtung " : "Fachrichtung: ", "specialty_other", patient ? " vorgesehen." : "."),
    responsible_party: selectedListOutput(
      "responsible_party",
      patient ? "An der Umsetzung beteiligt: " : "Beteiligt: ",
      ".",
    ),
    lifestyle_goals: selectedListOutput(
      "lifestyle_goals",
      patient ? "Sie möchten " : "Lebensstilziele: ",
      ".",
    ),
    barriers: selectedListOutput(
      "barriers",
      patient ? "Bei der Umsetzung sehen Sie folgende Hindernisse: " : "Hindernisse: ",
      ".",
    ),
    recommended: outputText(patient ? "Wir empfehlen Ihnen diesen Schritt." : "Empfehlung: ja."),
    individual_timeframe: answerText(patient ? "Der Zeitraum für den nächsten Schritt ist " : "Individueller Zeitraum: ", "individual_timeframe", "."),
    refusal_details: answerText(patient ? "Außerdem haben wir erläutert: " : "Ergänzende Aufklärung: ", "refusal_details"),
    other_measure: answerText(patient ? "Außerdem haben wir besprochen: " : "Maßnahme: ", "other_measure"),
  };
  if (patient) {
    optionMap.specialty = Object.fromEntries(specialties.map(({ value, label }) => [
      value,
      value === "weitere" ? noOutput : outputText(`Die weitere fachärztliche Betreuung ist in der Fachrichtung ${label} vorgesehen.`),
    ]));
  }

  return repeatable(fieldTexts, optionMap);
}

const measureBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Besprochene Maßnahmen",
  blockType: "repeatable",
  required: false,
  additionalFields: measureFields,
}, {
  ...measureVariant("patientenbrief"),
  introductionText: "Über die folgenden Schritte haben wir gesprochen:",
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

const warningSymptoms: PracticeDocumentationFieldOptionInput[] = [
  { value: "atemnot", label: "Atemnot" },
  { value: "brustschmerz", label: "Brustschmerz" },
  { value: "bewusstseinsstoerung", label: "Bewusstseinsstörung" },
  { value: "neurologische_symptome", label: "Neue neurologische Symptome" },
  { value: "verschlechterung", label: "Deutliche Verschlechterung der besprochenen Beschwerden" },
  { value: "neue_starke_beschwerden", label: "Neue starke Beschwerden" },
  { value: "fieber_infektzeichen", label: "Fieber oder relevante Infektzeichen" },
  { value: "sonstiges", label: "Sonstiges Warnzeichen" },
];

const safetyNetActions: PracticeDocumentationFieldOptionInput[] = [
  { value: "notruf_112", label: "Notruf 112" },
  { value: "notaufnahme", label: "Notaufnahme aufsuchen" },
  { value: "bereitschaft_116117", label: "Bereitschaftsdienst 116117 kontaktieren" },
  { value: "hausarztpraxis", label: "Hausarztpraxis kontaktieren" },
  { value: "individuell", label: "Individuell vereinbartes Vorgehen" },
  { value: "kein_vorgehen", label: "Kein konkretes Vorgehen festgelegt" },
];

const safetyNetBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Sicherheitsnetz",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    {
      id: "warning_symptom",
      label: "Welche Warnzeichen wurden tatsächlich besprochen?",
      type: "multi_select",
      required: true,
      options: warningSymptoms,
    },
    {
      id: "warning_other",
      label: "Sonstiges Warnzeichen",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "warning_symptom",
      showForOptionValues: ["sonstiges"],
    },
    {
      id: "action_if_warning",
      label: "Welches Vorgehen wurde für diese Warnzeichen besprochen?",
      type: "select",
      required: false,
      options: safetyNetActions,
    },
    {
      id: "action_other",
      label: "Individuell vereinbartes Vorgehen",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "action_if_warning",
      showForOptionValues: ["individuell"],
    },
  ],
}, repeatable({
  warning_symptom: selectedListOutput("warning_symptom", "Besprochene Warnzeichen: ", "."),
  warning_other: answerText("Weiteres besprochenes Warnzeichen: ", "warning_other", "."),
  action_other: answerText("Individuelles Vorgehen: ", "action_other"),
}, {
  warning_symptom: optionTexts(warningSymptoms, {
    atemnot: "Atemnot",
    brustschmerz: "Brustschmerz",
    bewusstseinsstoerung: "Bewusstseinsstörung",
    neurologische_symptome: "neue neurologische Symptome",
    verschlechterung: "deutliche Verschlechterung der besprochenen Beschwerden",
    neue_starke_beschwerden: "neue starke Beschwerden",
    fieber_infektzeichen: "Fieber oder relevante Infektzeichen",
    sonstiges: "",
  }),
  action_if_warning: Object.fromEntries([
    ["notruf_112", outputText("Falls eines dieser Warnzeichen auftritt, wählen Sie den Notruf 112.")],
    ["notaufnahme", outputText("Falls eines dieser Warnzeichen auftritt, suchen Sie die Notaufnahme auf.")],
    ["bereitschaft_116117", outputText("Falls eines dieser Warnzeichen auftritt, kontaktieren Sie den Bereitschaftsdienst unter 116117.")],
    ["hausarztpraxis", outputText("Falls eines dieser Warnzeichen auftritt, kontaktieren Sie Ihre Hausarztpraxis.")],
    ["individuell", {
      outputMode: "text",
      documentationSegments: [
        { kind: "text", text: "Falls eines dieser Warnzeichen auftritt, gilt das individuell vereinbarte Vorgehen: " },
        { kind: "answerRef", fieldId: "action_other" },
        { kind: "text", text: "." },
      ],
    }],
    ["kein_vorgehen", outputText("Für diese Warnzeichen wurde kein konkretes Vorgehen festgelegt.")],
  ]),
}), repeatable({
  warning_symptom: selectedListOutput("warning_symptom", "Warnzeichen: ", "."),
  warning_other: answerText("Weiteres Warnzeichen: ", "warning_other", "."),
  action_other: answerText("Vorgehen: ", "action_other"),
}, {
  warning_symptom: optionTexts(warningSymptoms, {
    atemnot: "Atemnot",
    brustschmerz: "Brustschmerz",
    bewusstseinsstoerung: "Bewusstseinsstörung",
    neurologische_symptome: "neue neurologische Symptome",
    verschlechterung: "deutliche Verschlechterung der besprochenen Beschwerden",
    neue_starke_beschwerden: "neue starke Beschwerden",
    fieber_infektzeichen: "Fieber oder relevante Infektzeichen",
    sonstiges: "",
  }),
  action_if_warning: Object.fromEntries([
    ["notruf_112", outputText("Bei diesen Warnzeichen: Notruf 112.")],
    ["notaufnahme", outputText("Bei diesen Warnzeichen: Notaufnahme aufsuchen.")],
    ["bereitschaft_116117", outputText("Bei diesen Warnzeichen: Bereitschaftsdienst 116117 kontaktieren.")],
    ["hausarztpraxis", outputText("Bei diesen Warnzeichen: Hausarztpraxis kontaktieren.")],
    ["individuell", outputText("Individuell vereinbartes Vorgehen.")],
    ["kein_vorgehen", outputText("Kein konkretes Vorgehen festgelegt.")],
  ]),
}));

const existingCareTypes: PracticeDocumentationFieldOptionInput[] = [
  { value: "hausarzt", label: "Hausärztliche Betreuung" },
  { value: "facharzt", label: "Fachärztliche Betreuung" },
  { value: "rehabilitation", label: "Rehabilitation" },
  { value: "heilmittel", label: "Heilmittelversorgung" },
  { value: "hilfsmittel", label: "Hilfsmittelversorgung" },
  { value: "pflege", label: "Pflege oder Unterstützung im Alltag" },
  { value: "sozialberatung", label: "Soziale Beratung oder Selbsthilfe" },
  { value: "sonstiges", label: "Sonstige bestehende Versorgung" },
];

const existingCareIntervals: PracticeDocumentationFieldOptionInput[] = [
  { value: "quartal", label: "1x im Quartal" },
  { value: "halbjaehrlich", label: "Halbjährlich" },
  { value: "jaehrlich", label: "Jährlich" },
  { value: "individuell", label: "Individuell" },
];

const careSituationBlock: PracticeDocumentationBlockInput = withVariants({
  title: "Bestehende Versorgung",
  blockType: "repeatable",
  required: false,
  additionalFields: [
    { id: "care_type", label: "Welche Versorgung besteht bereits?", type: "select", required: true, options: existingCareTypes },
    {
      id: "specialty",
      label: "Fachrichtung",
      type: "select",
      required: false,
      showForFieldId: "care_type",
      showForOptionValues: ["facharzt"],
      options: specialties,
    },
    {
      id: "specialty_other",
      label: "Weitere Fachrichtung",
      type: "text",
      required: true,
      maxLength: 120,
      showForFieldId: "specialty",
      showForOptionValues: ["weitere"],
    },
    {
      id: "care_interval",
      label: "Kontrollintervall",
      type: "select",
      required: false,
      showForFieldId: "care_type",
      showForOptionValues: ["hausarzt", "facharzt", "heilmittel", "rehabilitation", "hilfsmittel", "pflege"],
      options: existingCareIntervals,
    },
    {
      id: "care_interval_other",
      label: "Individuelles Kontrollintervall",
      type: "text",
      required: true,
      maxLength: 120,
      showForFieldId: "care_interval",
      showForOptionValues: ["individuell"],
    },
    {
      id: "care_type_other",
      label: "Sonstige bestehende Versorgung",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "care_type",
      showForOptionValues: ["sonstiges"],
    },
  ],
}, repeatable({
  specialty_other: answerText("Die Betreuung erfolgt in der Fachrichtung ", "specialty_other", "."),
  care_interval_other: answerText("Das Kontrollintervall lautet: ", "care_interval_other", "."),
  care_type_other: answerText("Es besteht außerdem folgende Versorgung: ", "care_type_other", "."),
}, {
  specialty: Object.fromEntries(specialties.map(({ value, label }) => [
    value,
    value === "weitere" ? noOutput : outputText(`Die Betreuung erfolgt in der Fachrichtung ${label}.`),
  ])),
  care_type: optionTexts(existingCareTypes, {
    hausarzt: "Sie werden bereits hausärztlich betreut.",
    facharzt: "Sie werden bereits fachärztlich betreut.",
    rehabilitation: "Sie nehmen bereits an einer Rehabilitation teil.",
    heilmittel: "Sie erhalten bereits Heilmittelversorgung.",
    hilfsmittel: "Sie werden bereits mit Hilfsmitteln versorgt.",
    pflege: "Sie erhalten bereits Pflege oder Unterstützung im Alltag.",
    sozialberatung: "Sie nutzen bereits soziale Beratung oder Selbsthilfe.",
  }),
  care_interval: optionTexts(existingCareIntervals, {
    quartal: "Die Kontrollen finden einmal im Quartal statt.",
    halbjaehrlich: "Die Kontrollen finden halbjährlich statt.",
    jaehrlich: "Die Kontrollen finden jährlich statt.",
    individuell: "Das Kontrollintervall ist individuell vereinbart.",
  }),
}), repeatable({
  specialty: answerText("FA-Fachrichtung: ", "specialty", "."),
  specialty_other: answerText("FA-Fachrichtung: ", "specialty_other", "."),
  care_interval_other: answerText("Intervall: ", "care_interval_other", "."),
  care_type_other: answerText("Versorgung: ", "care_type_other", "."),
}, {
  care_type: optionTexts(existingCareTypes, Object.fromEntries(existingCareTypes.map(({ value, label }) => [value, `${label}.`]))),
  care_interval: optionTexts(existingCareIntervals, Object.fromEntries(existingCareIntervals.map(({ value, label }) => [value, `${label}.`]))),
}));
careSituationBlock.outputVariants!.patientenbrief = variant(
  careSituationBlock.outputVariants!.patientenbrief!,
  "Liebe Patientin, lieber Patient,\n\nDamit Ihre gesundheitliche Versorgung auch weiterhin gut auf Ihre Bedürfnisse abgestimmt ist, fasst diese Übersicht die Inhalte unseres Gesprächs zusammen.",
);

const agreementOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "warnsymptome", label: "Warnsymptome besprochen" },
  { value: "notfallplan", label: "Notfallplan besprochen" },
  { value: "mitwirkung", label: "Eigenverantwortung und Mitwirkung besprochen" },
  { value: "sonstiges", label: "Sonstige individuelle Vereinbarung" },
];

const planAgreementsBlock = listBlock(
  "Besprochene Vereinbarungen",
  agreementOptions,
  "Folgende Punkte wurden besprochen:",
  "Vereinbarungen:",
  {
    additionalFields: [
      {
        id: "agreement_other",
        label: "Individuelle Vereinbarung",
        type: "text",
        required: true,
        maxLength: 240,
        showForOptionValues: ["sonstiges"],
      },
      {
        id: "agreement_responsible_party",
        label: "Wer ist beteiligt?",
        type: "multi_select",
        required: false,
        showForOptionValues: agreementOptions.map(({ value }) => value),
        options: responsibilityOptions,
      },
    ],
  },
);
for (const outputVariant of [planAgreementsBlock.outputVariants!.patientenbrief!, planAgreementsBlock.outputVariants!.krankenblatt!]) {
  outputVariant.optionTexts!.__primary!.sonstiges = noOutput;
  outputVariant.optionTexts!.__primary = {
    ...outputVariant.optionTexts!.__primary,
    warnsymptome: outputText("Warnsymptome"),
    notfallplan: outputText("Notfallplan"),
    mitwirkung: outputText("Aspekte der Eigenverantwortung und Mitwirkung"),
  };
  outputVariant.documentationSegments = outputVariant === planAgreementsBlock.outputVariants!.patientenbrief
    ? [
      { kind: "text", text: "Gemeinsam haben wir besprochen: " },
      { kind: "selectedOptionList", fieldId: "__primary" },
      { kind: "text", text: "." },
    ]
    : [
      { kind: "text", text: "Besprochen: " },
      { kind: "selectedOptionList", fieldId: "__primary" },
      { kind: "text", text: "." },
    ];
  outputVariant.fieldTexts = {
    agreement_other: answerText("Zusätzlich haben wir vereinbart: ", "agreement_other", "."),
    agreement_responsible_party: selectedListOutput("agreement_responsible_party", "Daran beteiligt sind: ", "."),
  };
  outputVariant.optionTexts!.agreement_responsible_party = optionTexts(responsibilityOptions, {
    patient: "Sie",
    angehoerige: "Ihre Angehörigen oder Bezugspersonen",
    hausarztpraxis: "Hausarztpraxis",
    facharzt: "Facharztpraxis/Leistungserbringer",
  });
}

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
const coProviderInformationOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "neue_diagnose", label: "Neue Diagnose / Begleiterkrankung" },
  { value: "befundveraenderung", label: "Relevante Befundveränderung" },
  { value: "medikamentenaenderung", label: "Medikamentenänderung" },
  { value: "behandlungsstrategie", label: "Änderung der Behandlungsstrategie" },
  { value: "einschraenkung", label: "Neue Einschränkung / Vorsichtsmaßnahme" },
  { value: "einordnung", label: "Ärztliche Einordnung / Verlauf" },
  { value: "therapie", label: "Therapeutisches Vorgehen" },
  { value: "funktion", label: "Funktionelle Einschränkung" },
  { value: "vorsicht", label: "Einschränkung / Vorsichtsmaßnahme" },
  { value: "unterstuetzung", label: "Unterstützungs- oder Pflegebedarf" },
  { value: "koordination", label: "Abgestimmtes weiteres Vorgehen" },
  { value: "sonstige", label: "Sonstige Information" },
];
const coProviderCompletedActionOptions: PracticeDocumentationFieldOptionInput[] = [
  { value: "hausarztkontrolle_durchgefuehrt", label: "Hausärztliche Kontrolle durchgeführt" },
  { value: "labor_veranlasst", label: "Laborkontrolle veranlasst" },
  { value: "labor_durchgefuehrt", label: "Laborkontrolle durchgeführt" },
  { value: "medikationsplan_aktualisiert", label: "Medikationsplan aktualisiert" },
  { value: "versorgung_koordiniert", label: "Unterstützende Versorgung koordiniert" },
  { value: "sonstige", label: "Sonstige bereits durchgeführte Maßnahme" },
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
      label: "Was soll dem Mitbehandler mitgeteilt werden?",
      type: "multi_select",
      required: true,
      options: coProviderInformationOptions,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "information_reason_other",
      label: "Sonstige mitzuteilende Information",
      type: "text",
      required: true,
      maxLength: 240,
      helperText: "Bitte Anlass kurz ohne abschließenden Punkt angeben.",
      showForFieldId: "information_reason",
      showForOptionValues: ["sonstige"],
    },
    {
      id: "completed_actions",
      label: "Welche bereits durchgeführten hausärztlichen Maßnahmen sollen ausdrücklich mitgeteilt werden?",
      type: "multi_select",
      required: false,
      options: coProviderCompletedActionOptions,
      showForFieldId: "inform",
      showForOptionValues: ["ja"],
    },
    {
      id: "completed_action_other",
      label: "Sonstige bereits durchgeführte Maßnahme",
      type: "text",
      required: true,
      maxLength: 240,
      showForFieldId: "completed_actions",
      showForOptionValues: ["sonstige"],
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
      label: "Weitere veranlasste oder vereinbarte Maßnahmen, die mitgeteilt werden sollen",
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
      completed_actions: noOutput,
      completed_action_other: noOutput,
      attachments: noOutput,
      other_attachment: noOutput,
      considerations: noOutput,
      consideration_other: noOutput,
      additional_actions: noOutput,
      additional_action_other: noOutput,
    }, {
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
      recipient: noOutput,
      recipient_specialty_other: answerText("Die Fachrichtung ist ", "recipient_specialty_other", "."),
      recipient_other: answerText("Die Mitteilung richtet sich an folgende Stelle: ", "recipient_other", "."),
      information_reason: selectedListOutput("information_reason", "Dabei geht es um ", "."),
      information_reason_other: answerText("Außerdem geht es um ", "information_reason_other", "."),
      completed_actions: selectedListOutput("completed_actions", "Wir haben bereits ", "."),
      completed_action_other: answerText("Zusätzlich haben wir Folgendes bereits erledigt: ", "completed_action_other", "."),
      attachments: selectedListOutput("attachments", "Beigefügt haben wir ", "."),
      other_attachment: answerText("Außerdem haben wir folgende Unterlage beigefügt: ", "other_attachment", "."),
      considerations: selectedListOutput("considerations", "Bitte berücksichtigen Sie bei der weiteren Versorgung ", "."),
      consideration_other: answerText("Weitere Bitte: ", "consideration_other", "."),
      additional_actions: selectedListOutput("additional_actions", "Außerdem wurde festgehalten: ", "."),
      additional_action_other: answerText("Außerdem wurde festgehalten: ", "additional_action_other", "."),
    }, {
      recipient_specialty: Object.fromEntries(specialties.map(({ value, label }) => [
        value,
        value === "weitere"
          ? noOutput
          : outputText(`Die fachärztliche Mitbehandlung erfolgt in der Fachrichtung ${label}.`),
      ])),
      information_reason: optionTexts(coProviderInformationOptions, {
        neue_diagnose: "eine neue Diagnose oder Begleiterkrankung",
        befundveraenderung: "eine relevante Befundveränderung",
        medikamentenaenderung: "eine Medikamentenänderung",
        behandlungsstrategie: "eine Änderung der Behandlungsstrategie",
        einschraenkung: "eine neue Einschränkung oder Vorsichtsmaßnahme",
        einordnung: "die ärztliche Einordnung oder den Verlauf",
        therapie: "das therapeutische Vorgehen",
        funktion: "funktionelle Einschränkungen",
        vorsicht: "Einschränkungen oder Vorsichtsmaßnahmen",
        unterstuetzung: "einen Unterstützungs- oder Pflegebedarf",
        koordination: "das abgestimmte weitere Vorgehen",
      }),
      completed_actions: optionTexts(coProviderCompletedActionOptions, {
        hausarztkontrolle_durchgefuehrt: "eine hausärztliche Kontrolle durchgeführt",
        labor_veranlasst: "eine Laborkontrolle veranlasst",
        labor_durchgefuehrt: "eine Laborkontrolle durchgeführt",
        medikationsplan_aktualisiert: "den Medikationsplan aktualisiert",
        versorgung_koordiniert: "die unterstützende Versorgung koordiniert",
      }),
      attachments: optionTexts(coProviderAttachments, {
        medikationsplan: "den aktuellen Medikationsplan",
        facharztbefund: "den Facharztbefund",
        entlassungsbericht: "den Entlassungsbericht",
        laborbefund: "den Laborbefund",
      }),
      considerations: optionTexts(coProviderConsiderationOptions, {
        therapieplan: "das aktuelle therapeutische Vorgehen",
        funktion: "funktionelle Einschränkungen",
        vorsicht: "die besprochenen Vorsichtsmaßnahmen",
        kontrolle: "die vereinbarte Verlaufskontrolle",
        abstimmung: "die Abstimmung des weiteren Vorgehens mit der Hausarztpraxis",
      }),
      additional_actions: optionTexts(coProviderActionOptions, {
        kontrolle_empfohlen: "eine empfohlene hausärztliche Kontrolle",
        kontrolle_vereinbart: "eine vereinbarte hausärztliche Kontrolle",
        labor_veranlasst: "eine hausärztlich veranlasste Laborkontrolle",
        medikationsplan_aktualisiert: "einen aktualisierten Medikationsplan",
        versorgung_koordiniert: "eine koordinierte unterstützende Versorgung",
      }),
    }), "Guten Tag,\n\nim Folgenden teilen wir Ihnen die zur weiteren Versorgung ausgewählten Informationen mit."),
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
  { key: "safety-net", section: 3, input: safetyNetBlock },
  { key: "co-provider", section: 3, input: coProviderBlock },
  { key: "care-situation", section: 1, input: careSituationBlock },
  { key: "plan-agreements", section: 3, input: planAgreementsBlock },
  { key: "health-history", section: 1, input: healthHistoryBlock },
  { key: "risk-factors", section: 1, input: riskFactorsBlock },
  { key: "prevention", section: 2, input: preventionBlock },
  { key: "immunization", section: 2, input: immunizationBlock },
  { key: "health-results", section: 1, input: healthResultsBlock },
];

export const FINDING_REVIEW_STANDARD_TEMPLATES: readonly FindingReviewStandardTemplate[] = [
  {
    key: FINDING_REVIEW_STANDARD_KEY,
    name: FINDING_REVIEW_STANDARD_NAME,
    sections: [
      ["findings", "patient-view", "functional-limitations", "patient-concerns"],
      ["counseling", "understanding", "therapy-goals", "measures"],
      ["safety-net", "co-provider"],
    ],
  },
  {
    key: PERSONAL_CARE_PLAN_STANDARD_KEY,
    name: PERSONAL_CARE_PLAN_STANDARD_NAME,
    sections: [
      ["care-situation", "patient-view", "functional-limitations", "patient-concerns"],
      ["counseling", "understanding", "therapy-goals", "measures"],
      ["plan-agreements", "safety-net", "co-provider"],
    ],
  },
];

const availableBlockKeys = new Set(blocks.map(({ key }) => key));
const packageBlockKeys = new Set(FINDING_REVIEW_STANDARD_TEMPLATES.flatMap(({ sections }) => sections.flat()));
export const FINDING_REVIEW_STANDARD_BLOCKS: readonly FindingReviewStandardBlock[] =
  blocks.filter(({ key }) => packageBlockKeys.has(key));

if (FINDING_REVIEW_STANDARD_TEMPLATES.some((template) =>
  template.sections.flat().some((key) => !availableBlockKeys.has(key)),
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
