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

});