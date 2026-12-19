/**
 * Tests für POST /api/anfrage/[slug] (Submit-Route).
 *
 * Nach Umstellung auf Practice.slug-Lookup:
 *   - Slug-Cascade: unbekannter Slug → 404.
 *   - Practice.is_approved=false → 404.
 *   - Practice.patient_communication_enabled=false → 404.
 *   - Practice ohne OWNER-Membership → 404.
 *   - Erfolgreicher Submit: DigitalRequest wird mit owner_practice_id
 *     und owner_account_id (OWNER der Practice) angelegt.
 *   - practice_form_id ist NULL (kein Bezug zu einem Formular).
 *   - Erfolgreicher Submit: 303-Redirect auf /anfrage/[slug]/eingegangen.
 *   - Ungültige E-Mail → 400.
 *   - Honeypot ausgelöst → 303 (keine DB-Schreibung).
 */

import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";

jest.mock("@/lib/websiteForms/submitRateLimit", () => ({
  IP_SLUG_RATE_LIMIT: { windowMs: 60000, max: 100 },
  EMAIL_HASH_RATE_LIMIT: { windowMs: 60000, max: 100 },
  createRateLimiter: () => ({ check: () => ({ allowed: true }) }),
  getClientIp: () => "1.2.3.4",
}));

jest.mock("@/lib/websiteForms/emailHash", () => ({
  hashSubmitterEmail: () => "hashed-email",
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    practice: {
      findUnique: jest.fn(),
    },
    digitalRequest: {
      create: jest.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/anfrage/[slug]/route";

type PrismaMock = {
  practice: { findUnique: jest.Mock };
  digitalRequest: { create: jest.Mock };
};
const pm = prisma as unknown as PrismaMock;

function activePractice(slug = "meine-praxis") {
  return {
    id: "p-1",
    is_approved: true,
    patient_communication_enabled: true,
    memberships: [{ account_id: "acc-owner" }],
  };
}

function makeJsonReq(slug: string, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/anfrage/${slug}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function validBody(over: Record<string, unknown> = {}) {
  return {
    submitter_name: "Max Mustermann",
    email: "max@example.com",
    birth_date: "1990-05-15",
    patient_relationship: "existing_patient",
    request_intent: "digital_request",
    requested_topics: ["AU"],
    company_website: "", // honeypot leer
    ...over,
  };
}

const CTX = (slug: string) => ({
  params: Promise.resolve({ slug }),
});

beforeEach(() => {
  pm.practice.findUnique.mockReset();
  pm.digitalRequest.create.mockReset();
  pm.digitalRequest.create.mockResolvedValue({ id: "dr-new" });
});

describe("POST /api/anfrage/[slug]", () => {
  it("akzeptiert einen neuen öffentlichen Praxis-Slug", async () => {
    pm.practice.findUnique.mockResolvedValueOnce(activePractice());
    const res = await POST(
      makeJsonReq("praxis-am-markt", validBody()),
      CTX("praxis-am-markt"),
    );
    expect(res.status).toBe(303);
    expect(pm.practice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { public_slug: "praxis-am-markt" } }),
    );
  });

  it("akzeptiert weiterhin den technischen Practice-Slug", async () => {
    pm.practice.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(activePractice());
    const res = await POST(
      makeJsonReq("technischer-slug", validBody()),
      CTX("technischer-slug"),
    );
    expect(res.status).toBe(303);
    expect(pm.practice.findUnique).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { slug: "technischer-slug" } }),
    );
  });

  it("gibt 404 zurück wenn keine Practice mit diesem Slug existiert", async () => {
    pm.practice.findUnique.mockResolvedValue(null);
    const res = await POST(makeJsonReq("unbekannt", validBody()), CTX("unbekannt"));
    expect(res.status).toBe(404);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("gibt 404 zurück wenn Practice.is_approved=false", async () => {
    pm.practice.findUnique.mockResolvedValue({
      ...activePractice(),
      is_approved: false,
    });
    const res = await POST(makeJsonReq("praxis-1", validBody()), CTX("praxis-1"));
    expect(res.status).toBe(404);
  });

  it("gibt 404 zurück wenn patient_communication_enabled=false", async () => {
    pm.practice.findUnique.mockResolvedValue({
      ...activePractice(),
      patient_communication_enabled: false,
    });
    const res = await POST(makeJsonReq("praxis-1", validBody()), CTX("praxis-1"));
    expect(res.status).toBe(404);
  });

  it("gibt 404 zurück wenn Practice keine OWNER-Membership hat", async () => {
    pm.practice.findUnique.mockResolvedValue({
      ...activePractice(),
      memberships: [],
    });
    const res = await POST(makeJsonReq("praxis-1", validBody()), CTX("praxis-1"));
    expect(res.status).toBe(404);
  });

  it("legt DigitalRequest mit owner_practice_id und owner_account_id an", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    expect(res.status).toBe(303);
    expect(pm.digitalRequest.create).toHaveBeenCalledTimes(1);
    const data = pm.digitalRequest.create.mock.calls[0][0].data;
    expect(data.owner_practice_id).toBe("p-1");
    expect(data.owner_account_id).toBe("acc-owner");
  });

  it("practice_form_id ist NULL (kein Bezug zu einem Formular)", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    const data = pm.digitalRequest.create.mock.calls[0][0].data;
    expect(data.practice_form_id).toBeUndefined();
  });

  it("303-Redirect auf /anfrage/[slug]/eingegangen nach Erfolg", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    expect(res.status).toBe(303);
    const location = res.headers.get("location") ?? "";
    expect(location).toContain("/anfrage/meine-praxis/eingegangen");
  });

  it("gibt 400 zurück wenn birth_date fehlt", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ birth_date: undefined })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toContain("Geburtsdatum");
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("gibt 400 zurück wenn birth_date leer ist", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ birth_date: "" })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("speichert birth_date_hash UND birth_date (Klartext) in der DB", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    const data = pm.digitalRequest.create.mock.calls[0][0].data;
    // Hash muss gesetzt sein
    expect(data.birth_date_hash).toBeTruthy();
    // Klartext-Geburtsdatum muss zusätzlich gespeichert sein
    expect(data.birth_date).toBe("1990-05-15");
  });

  it("gibt 400 zurück wenn requested_topics fehlt (leeres Array)", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ requested_topics: [] })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toContain("Anliegen");
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("gibt 400 zurück wenn requested_topics unbekannte Werte enthält", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ requested_topics: ["INVALID"] })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("speichert requested_topics als sortiertes Array in der DB", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    await POST(
      makeJsonReq("meine-praxis", validBody({ requested_topics: ["REFERRAL", "AU"] })),
      CTX("meine-praxis"),
    );
    const data = pm.digitalRequest.create.mock.calls[0][0].data;
    expect(data.requested_topics).toEqual(["AU", "REFERRAL"]);
    expect(data.concern_text).toBeNull();
  });

  it("akzeptiert und speichert ausschließlich REFERRAL", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ requested_topics: ["REFERRAL"] })),
      CTX("meine-praxis"),
    );

    expect(res.status).toBe(303);
    expect(pm.digitalRequest.create.mock.calls[0][0].data.requested_topics).toEqual(["REFERRAL"]);
  });

  it("speichert den Terminweg mit concern_text und ohne Kategorien", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    await POST(
      makeJsonReq("meine-praxis", validBody({
        request_intent: "existing_appointment",
        requested_topics: [],
        concern_text: "Kontrolle meiner Beschwerden",
      })),
      CTX("meine-praxis"),
    );
    const data = pm.digitalRequest.create.mock.calls[0][0].data;
    expect(data.request_intent).toBe("existing_appointment");
    expect(data.concern_text).toBe("Kontrolle meiner Beschwerden");
    expect(data.requested_topics).toBe(Prisma.DbNull);
  });

  it("speichert neue Terminanfragen mit eigenem Anliegenwert", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({
        request_intent: "appointment_request",
        requested_topics: [],
        concern_text: "Ich benötige einen Termin zur Blutentnahme.",
      })),
      CTX("meine-praxis"),
    );

    expect(res.status).toBe(303);
    const data = pm.digitalRequest.create.mock.calls[0][0].data;
    expect(data.request_intent).toBe("appointment_request");
    expect(data.concern_text).toBe("Ich benötige einen Termin zur Blutentnahme.");
    expect(data.requested_topics).toBe(Prisma.DbNull);
  });

  it("verlangt concern_text beim Terminweg und begrenzt ihn auf 500 Zeichen", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({
        request_intent: "existing_appointment",
        requested_topics: [],
        concern_text: "x".repeat(501),
      })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("lehnt unbekannte Patiententypen und Anliegenwege ab", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const invalidRelationship = await POST(
      makeJsonReq("meine-praxis", validBody({ patient_relationship: "staff" })),
      CTX("meine-praxis"),
    );
    expect(invalidRelationship.status).toBe(400);

    const invalidIntent = await POST(
      makeJsonReq("meine-praxis", validBody({ request_intent: "message" })),
      CTX("meine-praxis"),
    );
    expect(invalidIntent.status).toBe(400);
  });

  it("gibt 400 zurück bei ungültiger E-Mail", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ email: "kein-at" })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("gibt 400 zurück bei ungültigen Zeichen im Namen", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ submitter_name: "Max 😀" })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("gibt 400 zurück bei ungültigen Zeichen im Termin-Anliegen", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({
        request_intent: "existing_appointment",
        requested_topics: [],
        concern_text: "Beschwerden 😀",
      })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(400);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("gibt 303 zurück bei Honeypot-Auslösung (keine DB-Schreibung)", async () => {
    pm.practice.findUnique.mockResolvedValue(activePractice());
    const res = await POST(
      makeJsonReq("meine-praxis", validBody({ company_website: "spam" })),
      CTX("meine-praxis"),
    );
    expect(res.status).toBe(303);
    expect(pm.digitalRequest.create).not.toHaveBeenCalled();
  });

  it("sucht nach Practice.slug, nicht nach PracticeQuestionnaireForm.slug", async () => {
    pm.practice.findUnique.mockResolvedValue(null);
    await POST(makeJsonReq("neupatient-form", validBody()), CTX("neupatient-form"));
    expect(pm.practice.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { slug: "neupatient-form" } }),
    );
  });
});

// ---------------------------------------------------------------------------
// Notification-E-Mail Tests
// ---------------------------------------------------------------------------

const sendNotificationMock = jest.fn();
jest.mock("@/lib/mail/sendDigitalRequestNotificationEmail", () => ({
  sendDigitalRequestNotificationEmail: (...args: unknown[]) =>
    sendNotificationMock(...args),
}));

describe("POST /api/anfrage/[slug] – Notification-E-Mail", () => {
  beforeEach(() => {
    pm.practice.findUnique.mockReset();
    pm.digitalRequest.create.mockReset();
    pm.digitalRequest.create.mockResolvedValue({ id: "dr-new" });
    sendNotificationMock.mockReset();
    sendNotificationMock.mockResolvedValue("console");
  });

  it("sendet Notification-Mail wenn digital_request_notification_email gesetzt", async () => {
    pm.practice.findUnique.mockResolvedValue({
      ...activePractice(),
      digital_request_notification_email: "notify@praxis.de",
    });
    const res = await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    expect(res.status).toBe(303);
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(sendNotificationMock).toHaveBeenCalledWith({
      to: "notify@praxis.de",
      variant: "patient",
      practiceId: "p-1",
    });
  });

  it("sendet KEINE Notification-Mail wenn digital_request_notification_email null", async () => {
    pm.practice.findUnique.mockResolvedValue({
      ...activePractice(),
      digital_request_notification_email: null,
    });
    await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    expect(sendNotificationMock).not.toHaveBeenCalled();
  });

  it("gibt trotzdem 303 zurück wenn Notification-Mail fehlschlägt (best-effort)", async () => {
    pm.practice.findUnique.mockResolvedValue({
      ...activePractice(),
      digital_request_notification_email: "notify@praxis.de",
    });
    sendNotificationMock.mockRejectedValue(new Error("SMTP down"));
    const res = await POST(makeJsonReq("meine-praxis", validBody()), CTX("meine-praxis"));
    expect(res.status).toBe(303);
    expect(pm.digitalRequest.create).toHaveBeenCalledTimes(1);
  });
});
