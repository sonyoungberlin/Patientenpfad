import {
  parseTimeWindow,
  resolveGroupContent,
  validateTemplateStructure,
} from "@/lib/practiceOrganization/validation";

describe("Organisationsgrundlagen-Validierung", () => {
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
});
