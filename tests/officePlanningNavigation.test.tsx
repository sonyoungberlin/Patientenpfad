/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import PlanningClient from "@/app/office/planning/PlanningClient";

it("behält einen ungespeicherten Organisationsentwurf beim internen Tabwechsel", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const catalog = { ok: true, people: [], areas: [], groups: [], templates: [], library: [], taskProfiles: [], organizationRules: [], canDelete: false, timeZone: "Europe/Berlin" };
  globalThis.fetch = jest.fn(async (path: string) => ({ ok: true, json: async () => path.includes("catalog=1") ? catalog : { ok: true, plans: [] } })) as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PlanningClient initialDate="2026-12-28" organizationPlanningEnabled />));
    const note = container.querySelector<HTMLTextAreaElement>(".organization-plan-note textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(note, "Entwurf bleibt erhalten");
      note.dispatchEvent(new Event("input", { bubbles: true }));
      note.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const tab = (title: string) => [...container.querySelectorAll<HTMLButtonElement>(".planning-tabs button")].find((button) => button.textContent === title)!;
    await act(async () => tab("Schichtübersicht").click());
    await act(async () => tab("Direkter Organisationsabgleich").click());
    expect(container.querySelector<HTMLTextAreaElement>(".organization-plan-note textarea")?.value).toBe("Entwurf bleibt erhalten");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});