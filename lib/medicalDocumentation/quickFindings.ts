export type QuickFindingEntry = {
  fieldId: string;
  value: string;
  label: string;
  selectedText: string;
};

export type QuickFindingProfile = {
  id: string;
  title: string;
  description: string;
  requiredModuleIds: string[];
  entries: QuickFindingEntry[];
};

export const MEDICAL_QUICK_FINDING_PROFILES: QuickFindingProfile[] = [
  {
    id: "general-examination",
    title: "Allgemeiner Untersuchungsbefund",
    description: "Setzt ausschließlich die unten angezeigten, ausdrücklich bestätigten Normalbefunde.",
    requiredModuleIds: ["general-examination"],
    entries: [
      { fieldId: "exam-general-condition", value: "normal", label: "Allgemeinzustand", selectedText: "unauffällig" },
      { fieldId: "exam-nutrition", value: "normal", label: "Ernährungszustand", selectedText: "regelrecht" },
      { fieldId: "exam-care", value: "normal", label: "Pflegezustand", selectedText: "unauffällig" },
      { fieldId: "exam-consciousness", value: "awake", label: "Bewusstsein", selectedText: "wach" },
      { fieldId: "exam-orientation", value: "oriented", label: "Orientierung (Gesamtbeurteilung)", selectedText: "zu allen Qualitäten orientiert" },
      { fieldId: "exam-cooperation", value: "normal", label: "Kontakt / Kooperation", selectedText: "unauffällig" },
      { fieldId: "exam-hydration", value: "normal", label: "Hydratationszustand", selectedText: "unauffällig" },
      { fieldId: "exam-skin", value: "normal", label: "Haut", selectedText: "unauffällig" },
      { fieldId: "exam-mucosa", value: "normal", label: "Schleimhäute", selectedText: "unauffällig" },
      { fieldId: "exam-head", value: "normal", label: "Kopf", selectedText: "unauffällig" },
      { fieldId: "exam-neck", value: "normal", label: "Hals / Nacken", selectedText: "unauffällig" },
      { fieldId: "exam-eyes", value: "normal", label: "Augen", selectedText: "unauffällig" },
      { fieldId: "exam-ears", value: "normal", label: "Ohren", selectedText: "unauffällig" },
      { fieldId: "exam-nose", value: "normal", label: "Nase", selectedText: "unauffällig" },
      { fieldId: "exam-mouth", value: "normal", label: "Mund und Rachen", selectedText: "unauffällig" },
      { fieldId: "exam-lymph", value: "normal", label: "Lymphknoten", selectedText: "unauffällig" },
      { fieldId: "exam-thyroid", value: "normal", label: "Schilddrüse", selectedText: "unauffällig" },
      { fieldId: "exam-orientation-time", value: "oriented", label: "Orientierung zeitlich", selectedText: "orientiert" },
      { fieldId: "exam-orientation-place", value: "oriented", label: "Orientierung örtlich", selectedText: "orientiert" },
      { fieldId: "exam-orientation-situation", value: "oriented", label: "Orientierung situativ", selectedText: "orientiert" },
      { fieldId: "exam-orientation-person", value: "oriented", label: "Orientierung zur Person", selectedText: "orientiert" },
      { fieldId: "exam-skin-color", value: "usual", label: "Hautkolorit", selectedText: "alters-/konstitutionsentsprechend" },
      { fieldId: "exam-skin-turgor", value: "normal", label: "Hautturgor", selectedText: "regelrecht" },
      { fieldId: "exam-skin-lesions", value: "none-seen", label: "Hautveränderungen", selectedText: "keine sichtbaren Veränderungen" },
      { fieldId: "exam-mucosa-moisture", value: "moist", label: "Schleimhautfeuchtigkeit", selectedText: "feucht" },
    ],
  },
  {
    id: "cardiovascular-exam",
    title: "Herz-Kreislauf-Befund",
    description: "Setzt die explizit aufgeführten Auskultations- und Perfusionsbefunde.",
    requiredModuleIds: ["cardiovascular-exam"],
    entries: [
      { fieldId: "cardiovascular-exam-finding-1", value: "regular", label: "Rhythmus", selectedText: "regelmäßig" },
      { fieldId: "cardiovascular-exam-finding-2", value: "clear", label: "Herztöne", selectedText: "rein" },
      { fieldId: "cardiovascular-exam-finding-3", value: "none", label: "Herzgeräusch", selectedText: "kein Herzgeräusch auskultiert" },
      { fieldId: "cardiovascular-exam-finding-4", value: "warm", label: "Perfusion", selectedText: "warm" },
    ],
  },
  {
    id: "thorax-lung-exam",
    title: "Lungenbefund",
    description: "Beidseitigkeit wird explizit gesetzt und bleibt anschließend änderbar.",
    requiredModuleIds: ["thorax-lung-exam"],
    entries: [
      { fieldId: "thorax-lung-exam-finding-1", value: "regular", label: "Atemmuster", selectedText: "regelmäßig" },
      { fieldId: "thorax-lung-exam-finding-2", value: "vesicular", label: "Atemgeräusch", selectedText: "vesikulär" },
      { fieldId: "thorax-lung-exam-side", value: "bilateral", label: "Seite des auskultierten Atemgeräuschs", selectedText: "beidseits" },
      { fieldId: "thorax-lung-exam-finding-3", value: "none", label: "Zusatzgeräusche", selectedText: "keine auskultiert" },
      { fieldId: "thorax-lung-exam-finding-4", value: "resonant", label: "Perkussion", selectedText: "sonor" },
    ],
  },
  {
    id: "abdomen-examination",
    title: "Abdomenbefund",
    description: "Setzt Darmgeräusche, Auskultation, Perkussion und eine ausdrücklich untersuchte, diffuse Negativbefund-Zeile.",
    requiredModuleIds: ["abdomen-examination"],
    entries: [
      { fieldId: "abdomen-bowel-sounds", value: "regular", label: "Darmgeräusche", selectedText: "regelrecht" },
      { fieldId: "abdomen-bruits", value: "none-heard", label: "Strömungsgeräusche", selectedText: "keine auskultiert" },
      { fieldId: "abdomen-percussion", value: "resonant", label: "Perkussionsbefund", selectedText: "sonor / tympanitisch" },
      {
        fieldId: "abdomen-regions",
        value: JSON.stringify([{
          "abd-region": "diffuse",
          "abd-tenderness": "negative",
          "abd-guarding": "negative",
          "abd-rebound": "negative",
        }]),
        label: "Abdominale Palpation",
        selectedText: "diffus: kein Druckschmerz, keine Abwehrspannung, kein Loslassschmerz",
      },
    ],
  },
  {
    id: "orienting-neurology",
    title: "Orientierende Neurologie",
    description: "Setzt nur die aufgeführten orientierenden Befunde. Nicht enthaltene Untersuchungen bleiben leer.",
    requiredModuleIds: [
      "neuro-consciousness",
      "neuro-orientation",
      "neuro-language",
      "pupil-eye-neuro-exam",
      "motor-neuro-exam",
      "sensory-reflex-neuro-exam",
      "coordination-gait-neuro-exam",
    ],
    entries: [
      { fieldId: "neuro-consciousness-f1", value: "awake", label: "Bewusstsein", selectedText: "wach" },
      { fieldId: "neuro-orientation-f1", value: "time, place, situation, person", label: "Orientierung", selectedText: "zeitlich, örtlich, situativ und zur Person" },
      { fieldId: "neuro-language-f1", value: "fluent", label: "Sprachbefund", selectedText: "flüssig" },
      { fieldId: "pupil-eye-neuro-exam-f1", value: "equal", label: "Pupillen", selectedText: "isokor" },
      { fieldId: "pupil-eye-neuro-exam-f2", value: "full", label: "Augenmotorik", selectedText: "frei" },
      { fieldId: "pupil-eye-neuro-exam-f3", value: "no-defect", label: "Gesichtsfeld", selectedText: "im orientierenden Test kein Ausfall" },
      { fieldId: "motor-neuro-exam-f2", value: "usual", label: "Muskeltonus", selectedText: "regelrecht" },
      { fieldId: "motor-neuro-exam-f3", value: "no-drift", label: "Halteversuch", selectedText: "kein Absinken beobachtet" },
      { fieldId: "sensory-reflex-neuro-exam-f1", value: "intact", label: "Sensibilität", selectedText: "im geprüften Gebiet intakt" },
      { fieldId: "sensory-reflex-neuro-exam-f2", value: "symmetric", label: "Muskeleigenreflexe", selectedText: "seitengleich" },
      { fieldId: "sensory-reflex-neuro-exam-f3", value: "absent", label: "Pyramidenbahnzeichen", selectedText: "nicht ausgelöst" },
      { fieldId: "coordination-gait-neuro-exam-f1", value: "accurate", label: "Koordination", selectedText: "zielgerichtet" },
      { fieldId: "coordination-gait-neuro-exam-f2", value: "not-observed", label: "Tremor", selectedText: "nicht beobachtet" },
      { fieldId: "coordination-gait-neuro-exam-f3", value: "stable", label: "Gangbild", selectedText: "sicher im geprüften Gang" },
      { fieldId: "coordination-gait-neuro-exam-f4", value: "not-present", label: "Meningismus", selectedText: "nicht festgestellt" },
    ],
  },
];
