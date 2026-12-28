import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PlanningClient from "@/app/office/planning/PlanningClient";

describe("Office-Planung Vorschau", () => {
  it("zeigt auch an einem schichtfreien Tag alle acht Personen in fester Reihenfolge", () => {
    const html = renderToStaticMarkup(createElement(PlanningClient, { initialDate: "2026-12-27" }));

    expect((html.match(/class="planning-person-heading"/g) ?? [])).toHaveLength(8);
    expect(html).toContain("Lena Hartmann");
    expect(html).toContain("Jonas Richter");
    expect(html).toContain("Dr. Weber");
    expect(html).toContain("Vorschau · Beispieldaten");
    expect(html).toContain("keine tatsächliche Anwesenheit");
    expect(html.indexOf("LH</strong>")).toBeLessThan(html.indexOf("JR</strong>"));
    expect(html.indexOf("JR</strong>")).toBeLessThan(html.indexOf("AD</strong>"));
  });

  it("zeigt Schichtzeiten und den Einstieg in Organisationspläne", () => {
    const html = renderToStaticMarkup(createElement(PlanningClient, { initialDate: "2026-12-28", organizationPlanningEnabled: true }));

    expect(html).toContain("07:00–13:00");
    expect(html).toContain("Schichtübersicht");
    expect(html).toContain("Direkter Organisationsabgleich");
    expect(html).toContain("type=\"date\"");
  });

  it("lässt die Personalübersicht sichtbar und blendet den Planreiter ohne Praxisfreigabe aus", () => {
    const html = renderToStaticMarkup(createElement(PlanningClient, { initialDate: "2026-12-28" }));

    expect(html).toContain("Personal- und Organisationsplanung");
    expect((html.match(/class=\"planning-person-heading\"/g) ?? [])).toHaveLength(8);
    expect(html).not.toContain("Direkter Organisationsabgleich");
  });

  it("zeigt gelieferte TimeMonkey-Schichten, aber keinen behaupteten Tiefstwert", () => {
    const html = renderToStaticMarkup(createElement(PlanningClient, { initialDate: "2026-12-28", initialData: {
      provider: "TIMEMONKEY", status: "incomplete", coverageUnproven: true, error: "Weitere Zeiten sind unklar.",
      people: [{ id: "person", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
      shifts: [{ id: "shift", sourceId: "source", personId: "person", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z",
        startDate: "2026-12-28", endDate: "2026-12-28", startTime: "08:00", endTime: "12:00", timeZone: "Europe/Berlin", label: null }],
    } }));
    expect(html).toContain("08:00–12:00");
    expect(html).toContain("Weitere Zeiten sind unklar.");
    expect(html).toContain("TimeMonkey · Nur Lesezugriff");
    expect(html).toContain("mindestens 1 gleichzeitig eingeplant");
    expect(html).not.toContain("Niedrigster Wert");
  });

});