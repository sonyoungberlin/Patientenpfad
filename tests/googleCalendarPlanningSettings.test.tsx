/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import GoogleCalendarPlanningSettings from "@/components/practice/GoogleCalendarPlanningSettings";

it("führt Dienstplananbindung ohne Anbieterzwang und Planpersonenverwaltung zentral", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ ok: true, configured: false, connection: null, people: [], calendars: [] }) })) as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<GoogleCalendarPlanningSettings />));
    expect(container.querySelector("h2")?.textContent).toBe("Dienstplananbindung");
    expect(container.textContent).toContain("weiterhin manuell im Office geführt werden");
    expect(container.querySelector('a[href="/practice/organization"]')?.textContent).toContain("Organisationsgrundlagen");
    expect(container.textContent).not.toContain("Vercel-Umgebungsvariablen");
    expect(container.textContent).not.toContain("Person hinzufügen");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});