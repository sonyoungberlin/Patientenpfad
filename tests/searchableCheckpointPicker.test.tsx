/**
 * @jest-environment jsdom
 */

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import SearchableCheckpointPicker from "@/components/practice/SearchableCheckpointPicker";
import CaseProfileDetailClient from "@/app/admin/practice-processes/[profileId]/CaseProfileDetailClient";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

describe("SearchableCheckpointPicker", () => {
  afterEach(() => document.body.replaceChildren());

  it("sucht Titel und Labels, sortiert Titel alphabetisch und setzt die Suche nach Auswahl zurück", async () => {
    const onSelect = jest.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(<SearchableCheckpointPicker
        options={[
          { id: "z-id", title: "Zweite Untersuchung", labels: ["Rückruf" ] },
          { id: "a-id", title: "Erste Untersuchung", labels: ["Rückruf" ] },
          { id: "other-id", title: "Andere Untersuchung", labels: ["Labor" ] },
        ]}
        onSelect={onSelect}
      />);
    });

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Checkpoint nach Titel oder Label suchen"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "zweite");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(Array.from(container.querySelectorAll<HTMLButtonElement>("[data-checkpoint-option]")).map((option) => option.textContent))
      .toEqual(["Zweite Untersuchung"]);

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "rückruf");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const options = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-checkpoint-option]"));
    expect(options.map((option) => option.textContent)).toEqual(["Erste Untersuchung", "Zweite Untersuchung"]);
    expect(options[0].textContent).not.toContain("a-id");

    await act(async () => options[0].click());
    expect(onSelect).toHaveBeenCalledWith("a-id");
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(container.querySelector('[aria-label="Checkpoint-Suchergebnisse"]')).toBeNull();

    await act(async () => root.unmount());
  });

  it("bietet bereits zugeordnete Checkpoints nicht erneut an und zeigt keine IDs", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(<CaseProfileDetailClient
        initialDraft={{
          title: "Arbeitsprozess",
          description: "",
          checkpointRefs: [{ checkpointId: "already-added-id", group: "" }],
        }}
        fixedId="arbeitsprozess"
        availableCheckpoints={[
          { id: "already-added-id", title: "Bereits zugeordnet", labels: ["Wichtig"] },
          { id: "available-id", title: "Noch verfügbar", labels: ["Wichtig"] },
        ]}
      />);
    });

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Checkpoint nach Titel oder Label suchen"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "wichtig");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(Array.from(container.querySelectorAll<HTMLButtonElement>("[data-checkpoint-option]")).map((option) => option.textContent))
      .toEqual(["Noch verfügbar"]);
    expect(container.textContent).toContain("Bereits zugeordnet");
    expect(container.textContent).not.toContain("already-added-id");
    expect(container.textContent).not.toContain("available-id");

    await act(async () => root.unmount());
  });
});