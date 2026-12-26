/** @jest-environment jsdom */

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlanTasks from "@/components/office/OrganizationPlanTasks";
import type { OrganizationPlanTaskInput } from "@/lib/office/planning/organizationPlanSnapshot";

const standard = { kind: "block", id: "standard" } as const;
const action = { kind: "block", id: "action" } as const;
const people = [
  { id: "alex", name: "Alex", initials: "A", color: "#225588" },
  { id: "robin", name: "Robin", initials: "R", color: "#225588" },
];
const library = [{ ...standard, title: "Arbeitsplatz" }, { ...action, title: "Termine anpassen" }]
  .map((item) => ({ ...item, description: null, availableForPlan: true, selectable: true, notices: [] }));

it("zeigt Profilstatus, behält Abweichungen bei Paketwechsel und übernimmt Ersatz nur manuell", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const changed = jest.fn();
  function Harness({ inherited }: { inherited: string }) {
    const [tasks, setTasks] = useState<OrganizationPlanTaskInput[]>();
    return <OrganizationPlanTasks content={[standard]} entries={tasks} inheritedIds={[inherited]} people={people} library={library}
      profiles={[{ personId: "alex", included: [standard], excluded: [] }, { personId: "robin", included: [], excluded: [standard] }]}
      replacements={[{ id: "rule-1", action, task: standard, groupId: "team-1", groupName: "Anmeldung", areaId: null, areaName: null }]}
      onChange={(entries) => { changed(entries); setTasks(entries); }} />;
  }
  try {
    await act(async () => root.render(<Harness inherited="alex" />));
    const details = container.querySelector("details")!;
    expect(details.querySelector("fieldset")).toBeNull();
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    expect(details.textContent).toContain("Alex: Im Profil enthalten");
    expect(details.textContent).toContain("Robin · Im Profil ausgeschlossen");
    expect(changed).not.toHaveBeenCalled();
    const assign = details.querySelector<HTMLSelectElement>("fieldset select")!;
    await act(async () => { assign.value = "robin"; assign.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => root.render(<Harness inherited="alex" />));
    expect(assign.value).toBe("robin");
    expect(details.querySelector("summary")?.textContent).toContain("1 einzeln zugeordnet");
    await act(async () => root.render(<Harness inherited="robin" />));
    expect(assign.value).toBe("robin");
    const adopt = [...details.querySelectorAll("button")].find((button) => button.textContent === "Ersatzhandlung übernehmen")!;
    await act(async () => adopt.click());
    expect(details.textContent).toContain("Termine anpassen (Ersatzhandlung)");
    expect(details.textContent).toContain("Eignung unbekannt");
    const [original, replacement] = changed.mock.calls.at(-1)![0] as OrganizationPlanTaskInput[];
    expect(original.assignedPersonId).toBe("robin");
    expect(replacement).toMatchObject({ replacementId: "rule-1", replacesTaskId: original.id, assignedPersonId: null });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});