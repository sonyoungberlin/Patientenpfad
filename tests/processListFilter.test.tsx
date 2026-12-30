/** @jest-environment jsdom */

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ProcessListFilter from "@/components/practice/ProcessListFilter";
import { processCategories } from "@/lib/practiceProcesses/processCategories";

it("kombiniert Titel- und Beschreibungssuche mit vorhandenen Kategorien und kann Filter zurücksetzen", () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, value: true });
  try {
    act(() => root.render(<ProcessListFilter empty="Keine Prozesse" rows={[
      { id: "one", title: "Anmeldung", description: "Telefon", categories: ["Organisation"], content: "Anmeldung" },
      { id: "two", title: "Labor", categories: ["Diagnostik"], content: "Labor" },
      { id: "three", title: "Sonstiges", description: "Telefon", content: "Sonstiges" },
    ]} />));
    const search = container.querySelector<HTMLInputElement>("input")!;
    const category = container.querySelector<HTMLSelectElement>("select")!;
    const list = () => [...container.querySelectorAll("li")].map((item) => item.textContent);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "TELEFON");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(list()).toEqual(["Anmeldung", "Sonstiges"]);
    act(() => { category.value = "Organisation"; category.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(list()).toEqual(["Anmeldung"]);
    act(() => { category.value = "__none__"; category.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(list()).toEqual(["Sonstiges"]);
    act(() => container.querySelector("button")!.click());
    expect(list()).toEqual(["Anmeldung", "Labor", "Sonstiges"]);
  } finally {
    act(() => root.unmount());
    container.remove();
    if (previous) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", previous);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

it("übernimmt nur vorhandene Gruppen der passenden Checkpoints, ohne sie zu duplizieren", () => {
  expect(processCategories([
    { checkpointId: "first", group: "Organisation" },
    { checkpointId: "second", group: "Organisation" },
    { checkpointId: "third", group: "Diagnostik" },
    { checkpointId: "fourth" },
  ], ["first", "second", "fourth"])).toEqual(["Organisation"]);
});