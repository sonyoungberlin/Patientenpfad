import { collectTaskStandards, confirmTaskStandard, emptyTaskProfile, parseTaskProfile, taskProfileStatus } from "@/lib/practiceOrganization/taskProfile";

const original = { kind: "process", id: "version-1" } as const;
const replacement = { kind: "process", id: "version-2" } as const;
const extra = { kind: "block", id: "extra" } as const;
const group = { id: "labor", name: "Labor", archived_at: null, content_refs: [original] };

it("kombiniert Gruppen und Vorlagen ohne doppelte Aufgaben und zeigt deren Herkunft", () => {
  const groups = [group, { ...group, id: "desk", name: "Anmeldung" }];
  const template = { id: "template", title: "MFA", archived_at: null, structure: {
    version: 2, groups: [{ groupId: "labor", sortOrder: 0, sharedBlockIds: [], functions: [], additionalContent: [extra] }], ungroupedFunctions: [],
  } };
  const standards = collectTaskStandards({ groupIds: ["labor", "desk"], templateIds: ["template"] }, groups, [template]);
  expect([...standards.keys()]).toEqual(["process:version-1", "block:extra"]);
  expect(standards.get("process:version-1")?.origins.map(({ label }) => label)).toEqual(["Labor", "Anmeldung", "MFA / Labor"]);
  const standard = standards.get("process:version-1")!;
  const profile = { ...emptyTaskProfile(), confirmed: [confirmTaskStandard(standard)] };
  expect(taskProfileStatus(profile, standard)).toBe("confirmed");
  expect(taskProfileStatus(profile, { ...standard, origins: standard.origins.slice(1) })).toBe("unknown");
});

it("behält Ausschlüsse gruppenübergreifend bei und bestätigt neue Fassungen nicht", () => {
  const profile = { ...emptyTaskProfile(), groupIds: ["labor", "desk"], excluded: [original], added: [extra] };
  expect(taskProfileStatus(profile, { ref: original, origins: [] })).toBe("excluded");
  expect(taskProfileStatus(profile, { ref: replacement, origins: [] })).toBe("unknown");
  expect(taskProfileStatus(profile, { ref: extra, origins: [] })).toBe("added");
  const standards = collectTaskStandards(profile, [{ ...group, content_refs: [replacement] }], []);
  expect([...standards.keys()]).toEqual(["process:version-2"]);
  expect(parseTaskProfile(profile)).toEqual(profile);
});

it("weist widersprüchliche oder doppelte Referenzen zurück", () => {
  const profile = { ...emptyTaskProfile(), excluded: [original] };
  expect(parseTaskProfile({ ...profile, added: [original] })).toBeNull();
  expect(parseTaskProfile({ ...profile, confirmed: [{ ref: original, sourceIds: ["group"] }] })).toBeNull();
  expect(parseTaskProfile({ ...profile, excluded: [original, original] })).toBeNull();
});