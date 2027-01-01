import { projectOrganizationChain } from "@/lib/practiceOrganization/chainProjection";

it("counts common steps once and preserves the join when a branch is excluded", () => {
  const chain = projectOrganizationChain({
    startStepId: "start",
    steps: ["start", "video", "office", "join"].map((id) => ({ id, catalogEntryId: id })),
    transitions: [
      { id: "choice", fromStepId: "start", kind: "QUESTION", question: { prompt: "Termin", answers: [
        { id: "video-exit", label: "Video", targetStepId: "video" },
        { id: "office-exit", label: "Vor Ort", targetStepId: "office" },
      ] } },
      { id: "video-join", fromStepId: "video", kind: "DIRECT", targetStepId: "join" },
      { id: "office-join", fromStepId: "office", kind: "DIRECT", targetStepId: "join" },
      { id: "end", fromStepId: "join", kind: "DIRECT", targetStepId: null },
    ],
  });
  expect(chain.steps.filter(({ required }) => required).map(({ id }) => id)).toEqual(["start", "join"]);
  expect(chain.excludedSteps([chain.branches[0].id])).toEqual(["video"]);
  expect(chain.excludedSteps([chain.branches[1].id])).toEqual(["office"]);
  expect(chain.excludedSteps([])).toEqual([]);
  expect(chain.canScheduleTogether(["video", "join"])).toBe(true);
  expect(chain.canScheduleTogether(["video", "office"])).toBe(false);
});