import {
  parseOrganizationRuleDefinition,
  parseReplacements,
  parseTimeWindow,
  parseTaskTimingAssignments,
  parseWorkTimeFrame,
  resolveGroupContent,
  validateTemplateStructure,
  validateTemplateTaskSelections,
} from "@/lib/practiceOrganization/validation";

it("akzeptiert nur konkrete Aufgaben aus der effektiven Paketfassung einer Vorlagenfunktion", () => {
  const chain = { kind: "chain", id: "collection" };
  const process = { kind: "case-profile", id: "sample-intake", standardEntryId: "standard-2" };
  const groups = [{ id: "lab", content_refs: [chain, process] }];
  const template = (selectedContent: unknown[], omittedContent: unknown[] = []) => validateTemplateStructure({
    version: 3, standardWeekdays: [1, 2, 3, 4, 5], ungroupedFunctions: [], groups: [{
      groupId: "lab", sortOrder: 0, sharedBlockIds: [], omittedContent,
      functions: [{ id: "lab-slot", title: "Labor", sortOrder: 0, blockIds: [], selectedContent }],
    }],
  })!;
  const valid = template([chain, process]);
  expect(valid.groups[0].functions[0].selectedContent).toEqual([chain, process]);
  expect(validateTemplateTaskSelections(valid, groups)).toBe(true);
  expect(validateTemplateTaskSelections(template([{ ...process, standardEntryId: "standard-1" }]), groups)).toBe(false);
  expect(validateTemplateTaskSelections(template([{ ...chain, id: "other-chain" }]), groups)).toBe(false);
  expect(validateTemplateTaskSelections(template([chain], [chain]), groups)).toBe(false);
  expect(validateTemplateTaskSelections(template([]), groups)).toBe(true);
});

describe("Organisationsgrundlagen-Validierung", () => {
  it("akzeptiert ausdrücklich vorbereitete Ausfallantworten ohne Ersatzaktion", () => {
    expect(parseReplacements([
      { id: "omit", action: null, task: { kind: "block", id: "opening" }, groupId: null, areaId: null, absenceResponse: { outcome: "omit" } },
      { id: "restrict", action: null, task: { kind: "block", id: "opening" }, groupId: null, areaId: null,
        absenceResponse: { outcome: "restrict", note: "Nur Notfälle bearbeiten." } },
      { id: "alternative", action: { kind: "block", id: "callback" }, task: { kind: "block", id: "opening" },
        groupId: null, areaId: null, absenceResponse: { outcome: "alternative" } },
    ])).toMatchObject([
      { id: "omit", absenceResponse: { outcome: "omit" } },
      { id: "restrict", absenceResponse: { outcome: "restrict", note: "Nur Notfälle bearbeiten." } },
      { id: "alternative", absenceResponse: { outcome: "alternative" } },
    ]);
    expect(parseReplacements([{ id: "invalid", action: null, task: null, groupId: null, areaId: null }])).toBeNull();
    expect(parseReplacements([{ id: "invalid", action: null, task: null, groupId: null, areaId: null,
      absenceResponse: { outcome: "restrict", note: " " } }])).toBeNull();
  });

  it("speichert die Sollbesetzung unabhängig von Personen und ergänzt keinen Bestand", () => {
    const slot = { id: "labor", title: "Labor", sortOrder: 0, blockIds: [], suggestedPersonId: null };
    const template = { version: 3, groups: [], ungroupedFunctions: [slot] };
    const staffingRequirement = { count: 2, startMinuteOfDay: 1320, endMinuteOfDay: 360 };
    expect(validateTemplateStructure(template)?.ungroupedFunctions[0]).not.toHaveProperty("staffingRequirement");
    expect(validateTemplateStructure({ ...template, ungroupedFunctions: [{ ...slot, staffingRequirement }] })?.ungroupedFunctions)
      .toEqual([{ ...slot, staffingRequirement }]);
    for (const invalid of [{ ...staffingRequirement, count: 0 }, { ...staffingRequirement, endMinuteOfDay: 1320 }, { ...staffingRequirement, startMinuteOfDay: 1440 }]) {
      expect(validateTemplateStructure({ ...template, ungroupedFunctions: [{ ...slot, staffingRequirement: invalid }] })).toBeNull();
    }
  });

  it("validiert optionale Wochenrahmen und auch Fenster über die Wochengrenze", () => {
    const sundayNight = { weekday: 7, startMinuteOfDay: 1320, endMinuteOfDay: 360 };
    const monday = { weekday: 1, startMinuteOfDay: 360, endMinuteOfDay: 540 };
    expect(parseWorkTimeFrame({ weeklyMinutes: null, windows: [] })).toBeNull();
    expect(parseWorkTimeFrame({ weeklyMinutes: 0, windows: [] })).toEqual({ weeklyMinutes: 0, windows: [] });
    expect(parseWorkTimeFrame({ weeklyMinutes: 1800, windows: [sundayNight, monday] })).toEqual({ weeklyMinutes: 1800, windows: [sundayNight, monday] });
    expect(parseWorkTimeFrame({ weeklyMinutes: 1800, windows: [sundayNight, { ...monday, startMinuteOfDay: 359 }] })).toBeUndefined();
    expect(parseWorkTimeFrame({ weeklyMinutes: -1, windows: [] })).toBeUndefined();
  });
  it("akzeptiert Zeitbindungen nur für zugeordnete Inhalte und validiert Mindestzahl und Rahmen", () => {
    const ref = { kind: "block", id: "opening" } as const;
    for (const timing of [{ mode: "point", minute: 0, minimum: 2 }, { mode: "period", start: 1320, end: 360, minimum: 1 },
      { mode: "flexible", start: null, end: null }, { mode: "flexible", start: 480, end: 540 }]) {
      expect(parseTaskTimingAssignments([{ ref, timing }], [ref])).toEqual([{ ref, timing }]);
      expect(parseTaskTimingAssignments([{ ref, timing }, { ref, timing }], [ref])).toBeNull();
      expect(parseTaskTimingAssignments([{ ref, timing }], [])).toBeNull();
    }
    expect(parseTaskTimingAssignments([{ ref, timing: { mode: "point", minute: 480, minimum: 0 } }], [ref])).toBeNull();
    expect(parseTaskTimingAssignments([{ ref, timing: { mode: "flexible", start: 480, end: null } }], [ref])).toBeNull();
  });
  it("validiert die beiden Organisationsregeltypen und optionale Zeitfenster", () => {
    expect(parseOrganizationRuleDefinition({
      type: "minimum_count",
      trigger: { kind: "process", id: "process-1" },
      triggerCount: 2,
      target: { kind: "group", id: "group-1" },
      requiredCount: 3,
      startTime: "22:00",
      endTime: "06:00",
    })).toMatchObject({ type: "minimum_count", triggerCount: 2, requiredCount: 3, startMinuteOfDay: 1320, endMinuteOfDay: 360 });
    expect(parseOrganizationRuleDefinition({
      type: "prerequisite_check", instruction: "Gerät freigegeben", scope: { kind: "area", id: "area-1" },
    })).toEqual({ type: "prerequisite_check", instruction: "Gerät freigegeben", scope: { kind: "area", id: "area-1" } });
    expect(parseOrganizationRuleDefinition({
      type: "minimum_count", trigger: { kind: "unknown", id: "x" }, triggerCount: 1,
      target: { kind: "group", id: "group-1" }, requiredCount: 1,
    })).toBeNull();
    expect(parseOrganizationRuleDefinition({
      type: "minimum_count", trigger: { kind: "block", id: "block-1" }, triggerCount: 0,
      target: { kind: "area", id: "area-1" }, requiredCount: 1,
    })).toBeNull();
    expect(parseOrganizationRuleDefinition({
      type: "prerequisite_check", instruction: " ", scope: null,
    })).toBeNull();
  });

  it("kombiniert aktuelle Gruppenstandards, alte Bausteine und V2-Ergänzungen ohne Duplikate", () => {
    const process = { kind: "process", id: "process-1" } as const;
    const block = { kind: "block", id: "block-1" } as const;
    const chain = { kind: "chain", id: "chain-1" } as const;
    const placement = { groupId: "group-1", sortOrder: 0, sharedBlockIds: [block.id], functions: [] };
    expect(resolveGroupContent([process, block], placement)).toEqual([process, block]);
    expect(resolveGroupContent([process, block], { ...placement, additionalContent: [chain], omittedContent: [process] })).toEqual([block, chain]);
  });
  it("akzeptiert Zeitfenster über Mitternacht als Minutenwerte", () => {
    expect(parseTimeWindow("22:30", "06:15")).toEqual({
      startMinuteOfDay: 1350,
      endMinuteOfDay: 375,
    });
  });

  it("akzeptiert fehlende Zeitfenster und verwirft gleiche oder ungültige Uhrzeiten", () => {
    expect(parseTimeWindow("", "")).toBeNull();
    expect(parseTimeWindow("08:00", "08:00")).toBeUndefined();
    expect(parseTimeWindow("24:00", "06:00")).toBeUndefined();
    expect(parseTimeWindow("08:00", "")).toBeUndefined();
  });

  it("validiert Gruppen, gemeinsame Bausteine und individuelle Funktionsplätze", () => {
    expect(validateTemplateStructure({
      version: 1,
      groups: [{
        groupId: "group-1",
        sortOrder: 0,
        sharedBlockIds: ["block-shared"],
        functions: [{
          id: "slot-1",
          title: "Labor",
          blockIds: ["block-individual"],
          suggestedPersonId: "person-1",
          sortOrder: 0,
        }],
      }],
      ungroupedFunctions: [{
        id: "slot-2",
        title: "Praxisabschluss",
        blockIds: [],
        suggestedPersonId: null,
        sortOrder: 0,
      }],
    })).toMatchObject({ version: 1, groups: [{ groupId: "group-1" }], ungroupedFunctions: [{ id: "slot-2" }] });
  });

  it("verwirft doppelte Gruppen, Funktionsplatz-IDs und Baustein-IDs", () => {
    expect(validateTemplateStructure({
      version: 1,
      groups: [
        { groupId: "group-1", sortOrder: 0, sharedBlockIds: [], functions: [] },
        { groupId: "group-1", sortOrder: 1, sharedBlockIds: [], functions: [] },
      ],
      ungroupedFunctions: [],
    })).toBeNull();
    expect(validateTemplateStructure({
      version: 1,
      groups: [{
        groupId: "group-1",
        sortOrder: 0,
        sharedBlockIds: ["block-1", "block-1"],
        functions: [],
      }],
      ungroupedFunctions: [],
    })).toBeNull();
  });

  it("bewahrt V1/V2-Kompatibilität und validiert V3-Standardtage sowie getrennte Personenzuweisungen", () => {
    const legacy = {
      groups: [],
      ungroupedFunctions: [{
        id: "slot-1",
        title: "Telefon",
        blockIds: [],
        suggestedPersonId: "person-suggested",
        sortOrder: 0,
      }],
    };
    expect(validateTemplateStructure({ ...legacy, version: 1 })).toMatchObject({ version: 1, ungroupedFunctions: [{ suggestedPersonId: "person-suggested" }] });
    expect(validateTemplateStructure({ ...legacy, version: 2 })).toMatchObject({ version: 2 });

    const version3 = validateTemplateStructure({
      ...legacy,
      version: 3,
      standardWeekdays: [1, 3, 5],
      ungroupedFunctions: [{ ...legacy.ungroupedFunctions[0], assignedPersonId: "person-assigned" }],
    });
    expect(version3).toMatchObject({
      version: 3,
      standardWeekdays: [1, 3, 5],
      ungroupedFunctions: [{ suggestedPersonId: "person-suggested", assignedPersonId: "person-assigned" }],
    });
    expect(validateTemplateStructure({ ...legacy, version: 3, standardWeekdays: [1, 1] })).toBeNull();
    expect(validateTemplateStructure({ ...legacy, version: 3, standardWeekdays: [7] })).toBeNull();
    expect(validateTemplateStructure({ ...legacy, version: 3, standardWeekdays: ["1"] })).toBeNull();
    expect(validateTemplateStructure({
      ...legacy,
      version: 3,
      standardWeekdays: [],
      ungroupedFunctions: [{ ...legacy.ungroupedFunctions[0], assignedPersonId: { id: "person-1" } }],
    })).toBeNull();
  });
});
