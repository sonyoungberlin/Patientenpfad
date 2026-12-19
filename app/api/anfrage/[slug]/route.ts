/**
 * Phase A (aktualisiert): Submit-Endpoint für Digitale Anfragen
 * (POST `/api/anfrage/[slug]`).
 *
 * Slug-Quelle: `Practice.slug` — praxisweit, unabhängig von
 * `PracticeQuestionnaireForm`. `practice_form_id` ist beim Anlegen null.
 *
 * Pipeline:
 *   1. Slug-Format validieren.
 *   2. Body parsen (FormData oder JSON).
 *   3. Honeypot prüfen → Treffer: identische Erfolgs-Antwort, KEINE DB-Schreibung.
 *   4. E-Mail validieren (Format).
 *   5. Rate-Limit (IP + Slug, best-effort in-memory).
 *   6. Practice + OWNER-Membership laden (Cascade: slug ungültig/deaktiviert → 404).
 *      Prüft nur `patient_communication_enabled`, NICHT `website_forms_enabled`.
 *      Keine `is_active`-Prüfung mehr (formularunabhängig).
 *   7. Rate-Limit (E-Mail-Hash, nach Practice-Lookup).
 *   8. Name validieren (min 1, max 100 Zeichen).
 *   9. E-Mail hashen (SHA-256).
 *  10. Geburtsdatum hashen (SHA-256, kein Klartext) – Pflichtfeld.
 *  11. Patiententyp und Anliegenweg validieren.
 *  12. Termintext oder Anliegen-Kategorien bedingt validieren.
 *  13. DigitalRequest anlegen (status = "new", practice_form_id = null).
 *  14. 303-Redirect auf `/anfrage/[slug]/eingegangen`.
 *
 * Antwort-Codes:
 *   - 303 → Erfolg (und Honeypot-Treffer).
 *   - 400 → Validierungsfehler (E-Mail oder Name).
 *   - 404 → Slug-Cascade negativ oder Practice nicht konfiguriert.
 *   - 429 → Rate-Limit überschritten.
 */

import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateSlug } from "@/lib/websiteForms/slug";
import {
  HONEYPOT_FIELD_NAME,
  isHoneypotTriggered,
  submitErrorMessage,
  validateSubmitterEmail,
} from "@/lib/websiteForms/submitValidation";
import { hashSubmitterEmail } from "@/lib/websiteForms/emailHash";
import {
  EMAIL_HASH_RATE_LIMIT,
  IP_SLUG_RATE_LIMIT,
  createRateLimiter,
  getClientIp,
} from "@/lib/websiteForms/submitRateLimit";
import { Prisma, PracticeRole } from "@prisma/client";
import { VALID_TOPICS } from "@/lib/digitalRequests/topics";
import { sendDigitalRequestNotificationEmail } from "@/lib/mail/sendDigitalRequestNotificationEmail";
import { resolvePracticeByPublicOrLegacySlug } from "@/lib/practice/publicProfile";
import { PRACTICE_SERVICE_UNAVAILABLE_MESSAGE } from "@/lib/practice/lifecycle";
import {
  ALLOWED_ANSWER_CHARACTERS_REGEX,
} from "@/lib/questionnaire/validateAnswerCharacters";

export const dynamic = "force-dynamic";

const ipSlugLimiter = createRateLimiter(IP_SLUG_RATE_LIMIT);
const emailHashLimiter = createRateLimiter(EMAIL_HASH_RATE_LIMIT);

const LOG_MARKER = "[anfrage/submit]";

type SubmitOutcome =
  | "success"
  | "invalid_body"
  | "invalid_email"
  | "invalid_name"
  | "invalid_birth_date"
  | "invalid_patient_relationship"
  | "invalid_request_intent"
  | "invalid_concern_text"
  | "invalid_topics"
  | "honeypot"
  | "not_found"
  | "rate_limited_ip"
  | "rate_limited_email"
  | "notification_mail_failed"
  | "unexpected_error";

function logSubmit(
  outcome: SubmitOutcome,
  extra: Record<string, unknown> = {},
): void {
  const payload = { event: "anfrage_submit", outcome, ...extra };
  if (outcome === "unexpected_error") {
    console.error(LOG_MARKER, payload);
  } else {
    console.info(LOG_MARKER, payload);
  }
}

function successRedirect(req: NextRequest, slug: string): NextResponse {
  const url = new URL(`/anfrage/${slug}/eingegangen`, req.url);
  return NextResponse.redirect(url, { status: 303 });
}

function notFoundHtml(): NextResponse {
  return new NextResponse("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

function unavailableHtml(): NextResponse {
  return new NextResponse(PRACTICE_SERVICE_UNAVAILABLE_MESSAGE, {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

type SubmitFields = {
  email: unknown;
  name: unknown;
  birth_date: unknown;
  patient_relationship: unknown;
  request_intent: unknown;
  concern_text: unknown;
  requested_topics: unknown;
  honeypot: unknown;
};

async function parseFields(
  req: NextRequest,
): Promise<SubmitFields | null> {
  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      return {
        email: body.email,
        name: body.submitter_name,
        birth_date: body.birth_date,
        patient_relationship: body.patient_relationship,
        request_intent: body.request_intent,
        concern_text: body.concern_text,
        requested_topics: body.requested_topics,
        honeypot: body[HONEYPOT_FIELD_NAME],
      };
    } catch {
      return null;
    }
  }

  try {
    const fd = await req.formData();
    return {
      email: fd.get("email"),
      name: fd.get("submitter_name"),
      birth_date: fd.get("birth_date"),
      patient_relationship: fd.get("patient_relationship"),
      request_intent: fd.get("request_intent"),
      concern_text: fd.get("concern_text"),
      // Mehrere Checkboxen mit name="requested_topic"
      requested_topics: fd.getAll("requested_topic"),
      honeypot: fd.get(HONEYPOT_FIELD_NAME),
    };
  } catch {
    return null;
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  let slugForRedirect: string | null = null;
  try {
    const { slug } = await params;

    // 1. Slug-Format prüfen.
    const slugValidation = validateSlug(slug);
    if (!slugValidation.ok) {
      return notFoundHtml();
    }
    slugForRedirect = slugValidation.slug;

    // 2. Body parsen.
    const fields = await parseFields(req);
    if (!fields) {
      logSubmit("invalid_body", { slug: slugValidation.slug });
      return new NextResponse("Bad Request", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    // 3. Honeypot.
    if (isHoneypotTriggered(fields.honeypot)) {
      logSubmit("honeypot", { slug: slugValidation.slug });
      return successRedirect(req, slugValidation.slug);
    }

    // 4. E-Mail validieren.
    const emailCheck = validateSubmitterEmail(fields.email);
    if (!emailCheck.ok) {
      logSubmit("invalid_email", { slug: slugValidation.slug });
      return new NextResponse(submitErrorMessage(emailCheck.error), {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    // 5. Rate-Limit (IP + Slug).
    const ip = getClientIp(req.headers);
    if (!ipSlugLimiter.check(`${ip}::${slugValidation.slug}`).allowed) {
      logSubmit("rate_limited_ip", { slug: slugValidation.slug });
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    // 6. Practice + OWNER-Membership laden.
    // Cascade: nicht gefunden / nicht freigegeben / patient_communication_enabled=false → 404.
    // website_forms_enabled wird bewusst NICHT geprüft.
    // is_active entfällt — die digitale Anfrage ist praxisweit, kein Formular-Feature.
    const practice = await resolvePracticeByPublicOrLegacySlug(
      slugValidation.slug,
      (where) =>
        prisma.practice.findUnique({
          where,
          select: {
            id: true,
            is_approved: true,
            disabled_at: true,
            patient_communication_enabled: true,
            digital_request_notification_email: true,
            memberships: {
              where: { role: PracticeRole.OWNER },
              select: { account_id: true },
              take: 1,
            },
          },
        }),
    );

    if (practice?.disabled_at != null) {
      return unavailableHtml();
    }
    if (
      !practice ||
      !practice.is_approved ||
      practice.disabled_at != null ||
      !practice.patient_communication_enabled ||
      practice.memberships.length === 0
    ) {
      logSubmit("not_found", { slug: slugValidation.slug });
      return notFoundHtml();
    }

    const ownerAccountId = practice.memberships[0].account_id;

    // 7. Rate-Limit (E-Mail-Hash) — nach Form-Lookup.
    const submitterEmailHash = hashSubmitterEmail(emailCheck.email);
    if (!emailHashLimiter.check(submitterEmailHash).allowed) {
      logSubmit("rate_limited_email", { slug: slugValidation.slug });
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    // 8. Name validieren.
    const rawName =
      typeof fields.name === "string" ? fields.name.trim() : "";
    if (
      rawName.length === 0 ||
      rawName.length > 100 ||
      !ALLOWED_ANSWER_CHARACTERS_REGEX.test(rawName)
    ) {
      logSubmit("invalid_name", { slug: slugValidation.slug });
      return new NextResponse(
        "Bitte geben Sie Ihren Namen ein (max. 100 Zeichen).",
        {
          status: 400,
          headers: { "content-type": "text/plain; charset=utf-8" },
        },
      );
    }

    // 9. E-Mail-Hash bereits in Schritt 7 berechnet (submitterEmailHash).

    // 10. Geburtsdatum ist Pflichtfeld — hashen, kein Klartext.
    if (
      typeof fields.birth_date !== "string" ||
      fields.birth_date.trim().length === 0
    ) {
      logSubmit("invalid_birth_date", { slug: slugValidation.slug });
      return new NextResponse(
        "Bitte geben Sie Ihr Geburtsdatum ein.",
        {
          status: 400,
          headers: { "content-type": "text/plain; charset=utf-8" },
        },
      );
    }
    let birthDateHash: string | null = null;
    if (
      typeof fields.birth_date === "string" &&
      fields.birth_date.trim().length > 0
    ) {
      birthDateHash = createHash("sha256")
        .update(fields.birth_date.trim())
        .digest("hex");
    }

    // 11. Patiententyp und Anliegenweg validieren.
    const patientRelationship =
      typeof fields.patient_relationship === "string"
        ? fields.patient_relationship.trim()
        : "";
    if (patientRelationship !== "existing_patient" && patientRelationship !== "new_patient") {
      logSubmit("invalid_patient_relationship", { slug: slugValidation.slug });
      return new NextResponse("Bitte wählen Sie aus, ob Sie bereits Patient/in sind.", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    const requestIntent =
      typeof fields.request_intent === "string"
        ? fields.request_intent.trim()
        : "";
    if (
      requestIntent !== "existing_appointment" &&
      requestIntent !== "appointment_request" &&
      requestIntent !== "digital_request"
    ) {
      logSubmit("invalid_request_intent", { slug: slugValidation.slug });
      return new NextResponse("Bitte wählen Sie aus, was Sie tun möchten.", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    // 12. Termintext oder Anliegen (requested_topics) bedingt validieren.
    const rawConcernText =
      typeof fields.concern_text === "string"
        ? fields.concern_text.trim()
        : "";
    if (
      (requestIntent === "existing_appointment" ||
        requestIntent === "appointment_request") &&
      (rawConcernText.length === 0 ||
        rawConcernText.length > 500 ||
        !ALLOWED_ANSWER_CHARACTERS_REGEX.test(rawConcernText))
    ) {
      logSubmit("invalid_concern_text", { slug: slugValidation.slug });
      return new NextResponse("Bitte beschreiben Sie kurz den Grund für Ihren Termin (max. 500 Zeichen).", {
        status: 400,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    const rawTopics: unknown[] = Array.isArray(fields.requested_topics)
      ? fields.requested_topics
      : [];
    const validTopics = rawTopics.filter(
      (t): t is string => typeof t === "string" && VALID_TOPICS.has(t),
    );
    if (requestIntent === "digital_request" && validTopics.length === 0) {
      logSubmit("invalid_topics", { slug: slugValidation.slug });
      return new NextResponse(
        "Bitte wählen Sie mindestens ein Anliegen aus.",
        {
          status: 400,
          headers: { "content-type": "text/plain; charset=utf-8" },
        },
      );
    }
    // Deduplizieren und sortieren für deterministischen JSON-Inhalt.
    const topics = [...new Set(validTopics)].sort();

    // 13. DigitalRequest anlegen.
    await prisma.digitalRequest.create({
      data: {
        owner_account_id: ownerAccountId,
        owner_practice_id: practice.id,
        // practice_form_id bleibt null — kein Bezug zu einem einzelnen Formular.
        submitter_name: rawName,
        submitter_email: emailCheck.email,
        submitter_email_hash: submitterEmailHash,
        birth_date: typeof fields.birth_date === "string" ? fields.birth_date.trim() : undefined,
        ...(birthDateHash !== null ? { birth_date_hash: birthDateHash } : {}),
        concern_text:
          requestIntent === "existing_appointment" || requestIntent === "appointment_request"
            ? rawConcernText
            : null,
        patient_relationship: patientRelationship,
        request_intent: requestIntent,
        requested_topics:
          requestIntent === "digital_request" ? topics : Prisma.DbNull,
        request_type: "patient",
        status: "new",
      },
      select: { id: true },
    });

    logSubmit("success", { slug: slugValidation.slug });

    // 13. Benachrichtigungs-E-Mail (best-effort).
    if (practice.digital_request_notification_email) {
      try {
        await sendDigitalRequestNotificationEmail({
          to: practice.digital_request_notification_email,
          variant: "patient",
          practiceId: practice.id,
        });
      } catch (mailErr) {
        logSubmit("notification_mail_failed", {
          slug: slugValidation.slug,
          detail: mailErr instanceof Error ? mailErr.message : "unknown",
        });
      }
    }

    // 14. Redirect.
    return successRedirect(req, slugValidation.slug);
  } catch (err) {
    console.error(LOG_MARKER, {
      event: "anfrage_submit",
      outcome: "unexpected_error",
      err,
    });
    return new NextResponse("Internal Server Error", {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}
