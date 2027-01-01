import type { PracticeCaseChainDefinition } from "@/lib/practiceChains/types";

export function projectOrganizationChain(definition: PracticeCaseChainDefinition) {
  const transitions = new Map(definition.transitions.map((transition) => [transition.fromStepId, transition]));
  const edges = new Map(definition.steps.map(({ id }) => {
    const transition = transitions.get(id);
    const exits = transition?.kind === "QUESTION" ? (transition.question?.answers ?? []).map((answer) => ({
      branchId: JSON.stringify([transition.fromStepId, answer.id]), target: answer.targetStepId,
    })) : transition ? [{ branchId: null, target: transition.targetStepId }] : [];
    return [id, exits];
  }));

  function walk(disabled = new Set<string>(), omittedStep?: string, start = definition.startStepId) {
    const pending = start ? [start] : [];
    const reached = new Set<string>();
    let ends = false;
    for (let cursor = 0; cursor < pending.length; cursor++) {
      const step = pending[cursor];
      if (step === omittedStep || reached.has(step) || !edges.has(step)) continue;
      reached.add(step);
      for (const edge of edges.get(step) ?? []) {
        if (edge.branchId !== null && disabled.has(edge.branchId)) continue;
        if (edge.target === null) ends = true;
        else if (edge.target) pending.push(edge.target);
      }
    }
    return { reached, ends };
  }

  const original = walk();
  const branches = definition.transitions.flatMap((transition) => {
    if (transition.kind !== "QUESTION" || !transition.question || !original.reached.has(transition.fromStepId)) return [];
    const { answers, prompt } = transition.question;
    return answers.map(({ id, label }) => ({ id: JSON.stringify([transition.fromStepId, id]), label, prompt }));
  });
  return {
    steps: definition.steps.filter(({ id }) => original.reached.has(id)).map((step) => ({
      ...step, required: original.ends && !walk(undefined, step.id).ends,
    })),
    branches,
    canFinish: original.ends,
    canScheduleTogether(stepIds: readonly string[]) {
      const reachable = stepIds.map((id) => walk(undefined, undefined, id));
      return stepIds.every((id, index) => original.reached.has(id) && reachable[index].ends &&
        stepIds.slice(index + 1).every((other, offset) => reachable[index].reached.has(other) || reachable[index + offset + 1].reached.has(id)));
    },
    excludedSteps(disabledBranchIds: readonly string[]) {
      const { reached } = walk(new Set(disabledBranchIds));
      return [...original.reached].filter((id) => !reached.has(id));
    },
  };
}