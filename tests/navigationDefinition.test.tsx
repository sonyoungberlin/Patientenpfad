import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AppShell from "@/components/AppShell";
import {
  getActiveNavigationItem,
  getAppShellContext,
  getNavigationSectionForPath,
  getVisibleNavigationSections,
} from "@/lib/navigation";
import DashboardPage from "@/app/dashboard/page";

let mockedPathname = "/dashboard";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
  usePathname: () => mockedPathname,
  redirect: jest.fn(),
}));

jest.mock("@/lib/auth", () => ({
  getSessionAccountFromCookies: jest.fn(),
}));

import { getSessionAccountFromCookies } from "@/lib/auth";

function account(
  role: "OWNER" | "ADMIN" | "USER" | "INBOX_ONLY" | "KIOSK" = "OWNER",
  overrides: Partial<ReturnType<typeof ownerAccount>> = {},
) {
  return {
    ...ownerAccount(),
    memberships: [{ practice_id: "p-1", role }],
    ...overrides,
  };
}

function ownerAccount() {
  return {
    id: "acc-owner",
    email: "owner@example.com",
    is_approved: true,
    is_admin: false,
    inquiry_assistant_enabled: true,
    patient_communication_enabled: true,
    website_forms_enabled: true,
    office_cases_enabled: true,
    arbeitsprozesse_enabled: true,
    current_practice: { id: "p-1" },
    memberships: [{ practice_id: "p-1", role: "OWNER" as const }],
  };
}

describe("zentrale Bereichsdefinition", () => {
  it.each([
    ["/questionnaires", "inbox", "Posteingang", "/context-icons/context-inbox.png"],
    ["/digital-requests/detail", "inbox", "Posteingang", "/context-icons/context-inbox.png"],
    ["/office-cases/applications/detail", "inbox", "Posteingang", "/context-icons/context-inbox.png"],
    ["/office-cases/questionnaire/detail", "inbox", "Posteingang", "/context-icons/context-inbox.png"],
    ["/inquiries/new", "patient", "Patient", "/context-icons/context-patient.png"],
    ["/cases/new", "patient", "Patient", "/context-icons/context-patient.png"],
    ["/cases/123", "patient", "Patient", "/context-icons/context-patient.png"],
    ["/cases/internal-documentation/123", "doctor", "Ärztlich", "/context-icons/context-doctor.png"],
    ["/office-cases/123", "office", "Office", "/context-icons/context-office.png"],
    ["/office/planning", "office", "Office", "/context-icons/context-office.png"],
    ["/workflow-cases/123", "office", "Office", "/context-icons/context-office.png"],
    ["/workflow-cases/internal-protocol/draft/m2", "practice", "Praxisverwaltung", null],
    ["/workflow-cases/internal-protocol/draft/m3", "practice", "Praxisverwaltung", null],
    ["/workflow-cases/internal-protocol/draft/m4", "practice", "Praxisverwaltung", null],
    ["/office-cases/questionnaire/new", "inbox", "Posteingang", "/context-icons/context-inbox.png"],
    ["/dashboard", null, null, null],
    ["/practice/members", null, null, null],
    ["/website-forms", null, null, null],
  ])("löst %s in den AppShell-Kontext auf", (pathname, id, label, iconSrc) => {
    expect(getAppShellContext(pathname)).toEqual(
      id ? { id, label, iconSrc } : null,
    );
  });

  it("liefert für Owner alle Bereiche und direkten Seitenlinks", () => {
    const sections = getVisibleNavigationSections(account());

    expect(sections.map((section) => section.title)).toEqual([
      "Posteingang",
      "Patientenkommunikation",
      "Patientenpfad",
      "Officepfad",
      "Arbeitsprozesse",
      "Praxisverwaltung",
    ]);
    expect(sections[0].items.map((item) => item.label)).toEqual([
      "Fragebogen-Posteingang",
      "Digitale Anfragen",
      "Bewerbungsanfragen",
      "Bewerber-Fragebögen",
    ]);
    expect(sections[1].items.map((item) => item.label)).toEqual([
      "Vorlagen",
      "Neue Nachricht",
      "Fragebogen zusammenstellen",
    ]);
    expect(sections[2].items.map((item) => item.label)).toEqual([
      "Fallliste",
      "Neuer Fall",
      "Interne Dokumentation",
    ]);
    expect(sections[3].items.map((item) => item.label)).toEqual([
      "Personal- und Organisationsplanung",
      "Officefälle",
      "Neuer Officefall",
      "Bewerbungsfragebögen",
      "Bewerbungsanfragen",
    ]);
    expect(sections[4].items.map((item) => item.label)).toEqual([
      "Arbeitsprozesse",
      "Neue Sitzung",
    ]);
    expect(sections[5].title).toBe("Praxisverwaltung");
    expect(sections[5].items.slice(0, 5).map(({ label, href }) => ({ label, href }))).toEqual([
      {
        label: "Übersicht",
        href: "/practice",
      },
      {
        label: "Praxisfälle",
        href: "/workflow-cases/internal-protocol/new",
      },
      {
        label: "Praxisfall-Ketten",
        href: "/practice/chains",
      },
      {
        label: "Dokumentationsbibliothek",
        href: "/practice/documentation-library",
      },
      {
        label: "Dokumentationsvorlagen",
        href: "/practice/documentation-templates",
      },
    ]);
  });

  it("zeigt Organisationsgrundlagen nur dem Owner der aktuellen Praxis", () => {
    const ownerLinks = getVisibleNavigationSections(account())
      .flatMap((section) => section.items)
      .map((item) => item.href);
    expect(ownerLinks).toContain("/practice/organization");

    for (const role of ["ADMIN", "USER", "INBOX_ONLY", "KIOSK"] as const) {
      const links = getVisibleNavigationSections(account(role))
        .flatMap((section) => section.items)
        .map((item) => item.href);
      expect(links).not.toContain("/practice/organization");
    }
  });

  it("beschränkt INBOX_ONLY auf den Fragebogen-Posteingang", () => {
    const sections = getVisibleNavigationSections(account("INBOX_ONLY"));

    expect(sections.map((section) => section.title)).toEqual(["Posteingang"]);
    expect(sections[0].items.map((item) => item.label)).toEqual([
      "Fragebogen-Posteingang",
    ]);
  });

  it("zeigt die Personal- und Organisationsplanung für USER mit Office-Freigabe", () => {
    const sections = getVisibleNavigationSections(account("USER"));
    const officeSection = sections.find((section) => section.id === "office-path");

    expect(officeSection?.items.map((item) => item.label)).toContain(
      "Personal- und Organisationsplanung",
    );
  });

  it("gibt KIOSK keine normale Navigation", () => {
    expect(getVisibleNavigationSections(account("KIOSK"))).toEqual([]);
  });

  it("zeigt den Administrationslink nur freigeschalteten Plattform-Admins", () => {
    mockedPathname = "/admin";
    const adminHtml = renderToStaticMarkup(
      <AppShell account={account("OWNER", { is_admin: true })} />,
    );
    expect(adminHtml).toContain('data-testid="admin-navigation-link"');
    expect(adminHtml).toContain('href="/admin"');
    expect(adminHtml).toContain('aria-current="page"');

    const ownerHtml = renderToStaticMarkup(<AppShell account={account()} />);
    expect(ownerHtml).not.toContain('data-testid="admin-navigation-link"');

    const unapprovedAdminHtml = renderToStaticMarkup(
      <AppShell account={account("OWNER", { is_admin: true, is_approved: false })} />,
    );
    expect(unapprovedAdminHtml).not.toContain('data-testid="admin-navigation-link"');
  });

  it("zeigt Plattform-Admins den Einstieg auch bei einer Kiosk-Mitgliedschaft", () => {
    const html = renderToStaticMarkup(
      <AppShell account={account("KIOSK", { is_admin: true })} />,
    );
    expect(html).toContain('data-testid="admin-navigation-link"');
    expect(html).not.toContain('data-testid="app-shell-section-nav"');
  });

  it("filtert Feature-abhängige Eingänge und Verwaltungsseiten", () => {
    const sections = getVisibleNavigationSections(
      account("OWNER", {
        patient_communication_enabled: false,
        website_forms_enabled: false,
        office_cases_enabled: false,
        arbeitsprozesse_enabled: false,
      }),
    );
    const labels = sections.flatMap((section) =>
      section.items.map((item) => item.label),
    );

    expect(labels).not.toContain("Digitale Anfragen");
    expect(labels).not.toContain("Bewerbungsanfragen");
    expect(labels).not.toContain("Bewerber-Fragebögen");
    expect(labels).not.toContain("Personal- und Organisationsplanung");
    expect(labels).not.toContain("Website-Formulare");
    expect(labels).toContain("Fallliste");
  });

  it.each([
    ["/inquiries/new", "patient-communication", "new-inquiry"],
    ["/inquiries/abc/m3", "patient-communication", "inquiry-templates"],
    ["/cases/abc/m2", "patient-path", "case-list"],
    ["/cases/internal-documentation/abc", "patient-path", "internal-documentation"],
    ["/practice/members", "practice-management", "practice-members"],
    ["/website-forms/abc", "practice-management", "website-forms"],
    ["/practice/documentation-library", "practice-management", "documentation-library"],
    ["/practice/documentation-templates", "practice-management", "documentation-templates"],
    ["/office-cases/applications/abc", "inbox", "applicant-inbox"],
    ["/office/planning", "office-path", "office-planning"],
    ["/office-cases/questionnaire/abc", "inbox", "applicant-questionnaire-inbox"],
    ["/office-cases/questionnaire/new", "inbox", "applicant-questionnaire-inbox"],
    ["/workflow-cases/abc", "workflow-path", "workflow-cases"],
    ["/workflow-cases/internal-protocol/new", "practice-management", "practice-cases"],
    ["/workflow-cases/internal-protocol/draft/m2", "practice-management", "practice-cases"],
    ["/workflow-cases/internal-protocol/draft/m3", "practice-management", "practice-cases"],
    ["/workflow-cases/internal-protocol/draft/m4", "practice-management", "practice-cases"],
  ])("ordnet Detailroute %s dem richtigen Menüpunkt zu", (pathname, sectionId, itemId) => {
    const sections = getVisibleNavigationSections(account());
    const section = getNavigationSectionForPath(sections, pathname);

    expect(section?.id).toBe(sectionId);
    expect(section && getActiveNavigationItem(section, pathname)).toBe(itemId);
  });
});

describe("AppShell Bereichsmenüs", () => {
  beforeEach(() => {
    mockedPathname = "/dashboard";
  });

  it.each([
    ["/questionnaires", "Posteingang", "/context-icons/context-inbox.png"],
    ["/inquiries", "Patient", "/context-icons/context-patient.png"],
    ["/cases/internal-documentation", "Ärztlich", "/context-icons/context-doctor.png"],
    ["/office-cases", "Office", "/context-icons/context-office.png"],
    ["/office/planning", "Office", "/context-icons/context-office.png"],
    ["/dashboard", null, null],
    ["/practice/members", null, null],
  ])("rendert den Kontext vor den Accountaktionen auf %s", (pathname, label, iconSrc) => {
    mockedPathname = pathname;
    const html = renderToStaticMarkup(<AppShell account={account()} />);

    if (label && iconSrc) {
      expect(html).toContain(`url=${encodeURIComponent(iconSrc)}`);
      expect(html).toContain('width="32"');
      expect(html).toContain('height="32"');
      expect(html).toContain('alt=""');
      expect(html).toContain(`title="Aktueller Kontext: ${label}"`);
      expect(html).toContain('role="img"');
      expect(html).not.toContain(`>${label}</span>`);
    } else if (label) {
      expect(html).toContain(`title="Aktueller Kontext: ${label}"`);
      expect(html).toContain(`>${label}</span>`);
    } else {
      expect(html).not.toContain('data-testid="app-shell-context"');
    }

    expect(html).toContain("owner@example.com");
    expect(html).toContain("Abmelden");
    expect(html).toContain('data-testid="app-shell-topline"');
    expect(html).toContain('data-testid="app-shell-account-group"');
    if (pathname !== "/dashboard") {
      expect(html).toContain('data-testid="app-shell-section-nav"');
    } else {
      expect(html).not.toContain('data-testid="app-shell-section-nav"');
    }
    if (label && iconSrc) {
      expect(html.indexOf('data-testid="app-shell-context"')).toBeGreaterThan(
        html.indexOf('data-testid="app-shell-account-group"'),
      );
      expect(html.indexOf('data-testid="app-shell-context"')).toBeGreaterThan(
        html.indexOf('data-testid="app-shell-section-nav"'),
      );
    }
  });

  it.each([
    ["/inquiries", ["Vorlagen", "Neue Nachricht", "Fragebogen zusammenstellen"]],
    ["/inquiries/new", ["Vorlagen", "Neue Nachricht", "Fragebogen zusammenstellen"]],
    ["/questionnaires", ["Fragebogen-Posteingang", "Digitale Anfragen", "Bewerbungsanfragen", "Bewerber-Fragebögen"]],
    ["/digital-requests/abc", ["Fragebogen-Posteingang", "Digitale Anfragen", "Bewerbungsanfragen", "Bewerber-Fragebögen"]],
    ["/office-cases/applications/abc", ["Fragebogen-Posteingang", "Digitale Anfragen", "Bewerbungsanfragen", "Bewerber-Fragebögen"]],
    ["/office-cases/questionnaire/abc", ["Fragebogen-Posteingang", "Digitale Anfragen", "Bewerbungsanfragen", "Bewerber-Fragebögen"]],
    ["/office-cases/questionnaire/new", ["Fragebogen-Posteingang", "Digitale Anfragen", "Bewerbungsanfragen", "Bewerber-Fragebögen"]],
    ["/workflow-cases", ["Arbeitsprozesse", "Neue Sitzung"]],
    ["/workflow-cases/new", ["Arbeitsprozesse", "Neue Sitzung"]],
    ["/cases/internal-documentation", ["Fallliste", "Neuer Fall", "Interne Dokumentation"]],
    ["/practice/signature", ["Dokumentationsbibliothek", "Dokumentationsvorlagen", "Praxiskatalog", "Mitglieder", "Signatur", "Website-Formulare"]],
  ])("zeigt auf %s das vollständige Bereichsmenü", (pathname, labels) => {
    mockedPathname = pathname;
    const html = renderToStaticMarkup(<AppShell account={account()} />);

    for (const label of labels) expect(html).toContain(label);
  });

  it("zeigt auf dem Dashboard dieselben Einganglinks wie die AppShell", async () => {
    const sections = getVisibleNavigationSections(account());
    const inboxLinks = sections
      .find((section) => section.id === "inbox")!
      .items.map((item) => item.href);
    (getSessionAccountFromCookies as jest.Mock).mockResolvedValue(account());

    const dashboardHtml = renderToStaticMarkup(await DashboardPage());
    const inboxTile = dashboardHtml.slice(
      dashboardHtml.indexOf('data-testid="inbox-tile"'),
      dashboardHtml.indexOf("</section>", dashboardHtml.indexOf('data-testid="inbox-tile"')),
    );

    mockedPathname = "/questionnaires";
    const shellHtml = renderToStaticMarkup(<AppShell account={account()} />);
    const dashboardLinks = Array.from(
      inboxTile.matchAll(/href="([^"]+)"/g),
      (match) => match[1],
    );
    const shellLinks = Array.from(
      shellHtml.matchAll(/href="([^"]+)"/g),
      (match) => match[1],
    ).filter((href) => inboxLinks.includes(href));

    expect(dashboardLinks).toEqual(inboxLinks);
    expect(shellLinks).toEqual(inboxLinks);
  });

  it("blendet Office-Eingänge ohne Office-Feature aus", () => {
    const noOffice = account("OWNER", { office_cases_enabled: false });
    const labels = getVisibleNavigationSections(noOffice)
      .find((section) => section.id === "inbox")!
      .items.map((item) => item.label);

    expect(labels).toEqual(["Fragebogen-Posteingang", "Digitale Anfragen"]);
  });

  it("ordnet den Officefall-Neustart dem Officepfad zu", () => {
    const sections = getVisibleNavigationSections(account());
    const section = getNavigationSectionForPath(sections, "/office-cases/new");

    expect(section?.id).toBe("office-path");
    expect(getActiveNavigationItem(section!, "/office-cases/new")).toBe(
      "new-office-case",
    );
  });
});