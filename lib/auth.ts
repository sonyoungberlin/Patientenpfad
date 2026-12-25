import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { KioskMode, PracticeRole } from "@prisma/client";
import { prisma } from "./prisma";
import { isPracticeActive } from "./practice/lifecycle";

export const SESSION_COOKIE = "pp_session";
export const KIOSK_ACCOUNT_COOKIE = "pp_kiosk_account";
export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/**
 * Phase P2: Praxis-Kontext, der zusammen mit dem Account aus der Session
 * geladen wird. Quelle ist `PracticeMembership` — aktuell ausschließlich die
 * OWNER-Membership des eingeloggten Accounts (P1-Backfill: genau eine pro
 * Account). Die Feature-Flags werden 1:1 aus der Practice gespiegelt und
 * sind ab P2 die Quelle der Wahrheit für `requireApprovedAccount` & Co.
 */
export type SessionPractice = {
  id: string;
  slug: string;
  name: string;
  is_approved: boolean;
  disabled_at?: Date | null;
  inquiry_assistant_enabled: boolean;
  patient_communication_enabled: boolean;
  website_forms_enabled: boolean;
  office_cases_enabled: boolean;
  organization_planning_enabled?: boolean;
  arbeitsprozesse_enabled: boolean;
};

/**
 * Phase P2: Mitgliedschaft eines Accounts in einer Practice (verschlankter
 * Snapshot zur Übergabe an Auth-Helper). Wird im selben Prisma-Call wie der
 * Account geladen, um zusätzliche Roundtrips in Routen zu vermeiden.
 */
export type SessionMembership = {
  practice_id: string;
  role: PracticeRole;
  kiosk_mode: KioskMode | null;
};

export type SessionAccount = {
  id: string;
  email: string;
  is_approved: boolean;
  is_admin: boolean;
  inquiry_assistant_enabled: boolean;
  patient_communication_enabled: boolean;
  website_forms_enabled: boolean;
  office_cases_enabled: boolean;
  arbeitsprozesse_enabled: boolean;
  /**
   * Phase P2: Aktive Praxis (OWNER-Membership des Accounts) oder `null`,
   * falls der Account (noch) keine Membership hat. In diesem Fall fallen
   * die Top-Level-Flags auf die Account-Werte zurück (= Verhalten vor P2).
   */
  current_practice: SessionPractice | null;
  /**
   * Phase P2: Alle Memberships des Accounts (Practice-ID + Rolle). Wird von
   * `requirePracticeRole` konsumiert; in P2 noch ohne produktive Aufrufer.
   */
  memberships: SessionMembership[];
};

/**
 * Phase P2 + Option C: Wählt aus den Memberships eines Accounts die
 * "aktuelle" Practice.
 * Strategie (Reihenfolge):
 *   1. `default_practice_id` (Option C, vom Plattform-Admin gesetzt) —
 *      **nur** wenn der Account dort tatsächlich Mitglied ist. Ungültige
 *      Defaults (z. B. nach Membership-Korrekturen) werden stillschweigend
 *      ignoriert; das Verhalten fällt dann auf 2./3. zurück.
 *   2. OWNER-Membership (nach P1-Backfill genau eine pro Account).
 *   3. Falls keine OWNER existiert: erste Membership nach `created_at`.
 *   4. Falls keine Membership existiert: `null` → Top-Level-Flags fallen auf
 *      die Account-Werte zurück (Sicherheitsnetz für nicht-migrierte Edge
 *      Cases und für Test-Doubles, die `memberships` weglassen).
 */
type LoadedMembership = {
  practice_id: string;
  role: PracticeRole;
  kiosk_mode: KioskMode | null;
  created_at: Date;
  practice: {
    id: string;
    slug: string;
    name: string;
    is_approved: boolean;
    disabled_at: Date | null;
    inquiry_assistant_enabled: boolean;
    patient_communication_enabled: boolean;
    website_forms_enabled: boolean;
    office_cases_enabled: boolean;
    organization_planning_enabled: boolean;
    arbeitsprozesse_enabled: boolean;
  };
};

function pickCurrentMembership(
  memberships: LoadedMembership[],
  defaultPracticeId: string | null | undefined,
): LoadedMembership | null {
  if (!memberships || memberships.length === 0) return null;
  const activeMemberships = memberships.filter((membership) => isPracticeActive(membership.practice));
  if (defaultPracticeId) {
    const def = activeMemberships.find((m) => m.practice_id === defaultPracticeId);
    if (def) return def;
    // Deaktivierter Default → aktive Practice bevorzugen.
  }
  const owner = activeMemberships.find((m) => m.role === PracticeRole.OWNER);
  if (owner) return owner;
  const sorted = [...activeMemberships].sort(
    (a, b) => a.created_at.getTime() - b.created_at.getTime(),
  );
  return sorted[0] ?? memberships[0] ?? null;
}

async function resolveAccount(token: string | undefined): Promise<SessionAccount | null> {
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: {
      account: {
        select: {
          id: true,
          email: true,
          is_approved: true,
          is_admin: true,
          inquiry_assistant_enabled: true,
          patient_communication_enabled: true,
          website_forms_enabled: true,
          office_cases_enabled: true,
          arbeitsprozesse_enabled: true,
          default_practice_id: true,
          memberships: {
            select: {
              practice_id: true,
              role: true,
              kiosk_mode: true,
              created_at: true,
              practice: {
                select: {
                  id: true,
                  slug: true,
                  name: true,
                  is_approved: true,
                  disabled_at: true,
                  inquiry_assistant_enabled: true,
                  patient_communication_enabled: true,
                  website_forms_enabled: true,
                  office_cases_enabled: true,
                  organization_planning_enabled: true,
                  arbeitsprozesse_enabled: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session) return null;

  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { token } }).catch(() => {});
    return null;
  }

  const account = session.account;
  // P2: `memberships` kann in Test-Doubles fehlen → defensiv leeres Array.
  const loadedMemberships: LoadedMembership[] = Array.isArray(
    (account as { memberships?: unknown }).memberships,
  )
    ? ((account as unknown as { memberships: LoadedMembership[] }).memberships)
    : [];

  const picked = pickCurrentMembership(
    loadedMemberships,
    (account as { default_practice_id?: string | null }).default_practice_id ??
      null,
  );
  const current_practice: SessionPractice | null = picked
    ? {
        id: picked.practice.id,
        slug: picked.practice.slug,
        name: picked.practice.name,
        is_approved: picked.practice.is_approved,
        disabled_at: picked.practice.disabled_at,
        inquiry_assistant_enabled: picked.practice.inquiry_assistant_enabled,
        patient_communication_enabled:
          picked.practice.patient_communication_enabled,
        website_forms_enabled: picked.practice.website_forms_enabled,
        office_cases_enabled: picked.practice.office_cases_enabled,
        organization_planning_enabled: picked.practice.organization_planning_enabled,
        arbeitsprozesse_enabled: picked.practice.arbeitsprozesse_enabled,
      }
    : null;

  const memberships: SessionMembership[] = loadedMemberships.map((m) => ({
    practice_id: m.practice_id,
    role: m.role,
    kiosk_mode: m.kiosk_mode ?? null,
  }));

  // P2: Top-Level-Flags spiegeln current_practice, falls vorhanden. So sehen
  // auch die ~25 bestehenden Inline-Checks (`!account.is_approved`,
  // `!account.inquiry_assistant_enabled`, …) automatisch die Practice-Werte,
  // ohne dass die Routen angefasst werden. Nach P1-Backfill sind die Werte
  // wertgleich → beobachtbares Verhalten unverändert.
  const effective: Pick<
    SessionAccount,
    | "is_approved"
    | "inquiry_assistant_enabled"
    | "patient_communication_enabled"
    | "website_forms_enabled"
    | "office_cases_enabled"
    | "arbeitsprozesse_enabled"
  > = current_practice
    ? {
        is_approved: isPracticeActive(current_practice),
        inquiry_assistant_enabled: current_practice.inquiry_assistant_enabled,
        patient_communication_enabled:
          current_practice.patient_communication_enabled,
        website_forms_enabled: current_practice.website_forms_enabled,
        office_cases_enabled: current_practice.office_cases_enabled,
        arbeitsprozesse_enabled: current_practice.arbeitsprozesse_enabled,
      }
    : {
        is_approved: account.is_approved,
        inquiry_assistant_enabled: account.inquiry_assistant_enabled,
        patient_communication_enabled: account.patient_communication_enabled,
        website_forms_enabled: account.website_forms_enabled,
        office_cases_enabled: (account as { office_cases_enabled?: boolean }).office_cases_enabled ?? false,
        arbeitsprozesse_enabled: (account as { arbeitsprozesse_enabled?: boolean }).arbeitsprozesse_enabled ?? false,
      };

  return {
    id: account.id,
    email: account.email,
    is_admin: account.is_admin,
    is_approved: effective.is_approved,
    inquiry_assistant_enabled: effective.inquiry_assistant_enabled,
    patient_communication_enabled: effective.patient_communication_enabled,
    website_forms_enabled: effective.website_forms_enabled,
    office_cases_enabled: effective.office_cases_enabled,
    arbeitsprozesse_enabled: effective.arbeitsprozesse_enabled,
    current_practice,
    memberships,
  };
}

/**
 * Liest das Session-Cookie aus dem eingehenden Request und gibt den zugehörigen
 * Account zurück. Gibt null zurück wenn kein gültiges Token vorhanden oder die
 * Session abgelaufen ist.
 */
export async function getSessionAccount(
  req: NextRequest,
): Promise<SessionAccount | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const account = await resolveAccount(token);
  return isCurrentMembershipKiosk(account) ? null : account;
}

/**
 * Liest das Session-Cookie aus den Next.js-Headers (für Server-Components / page.tsx).
 * Gibt null zurück wenn kein gültiges Token vorhanden oder die Session abgelaufen ist.
 */
export async function getSessionAccountFromCookies(): Promise<SessionAccount | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const account = await resolveAccount(token);
  return isCurrentMembershipKiosk(account) ? null : account;
}

function isCurrentMembershipKiosk(account: SessionAccount | null): boolean {
  const practiceId = account?.current_practice?.id;
  if (!account || account.is_admin || !practiceId) return false;
  return account.memberships.some(
    (membership) =>
      membership.practice_id === practiceId &&
      membership.role === PracticeRole.KIOSK,
  );
}

export function getCurrentKioskMode(
  account: Pick<SessionAccount, "current_practice" | "memberships">,
): KioskMode | null {
  const practiceId = account.current_practice?.id;
  if (!practiceId) return null;
  const membership = account.memberships.find(
    (entry) =>
      entry.practice_id === practiceId &&
      entry.role === PracticeRole.KIOSK,
  );
  return membership?.kiosk_mode ?? null;
}

export async function getKioskSessionAccount(
  req: NextRequest,
): Promise<SessionAccount | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const account = await resolveAccount(token);
  if (!account?.is_approved || !isCurrentMembershipKiosk(account)) return null;
  return account;
}

export async function getKioskSessionAccountFromCookies(): Promise<SessionAccount | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const account = await resolveAccount(token);
  if (!account?.is_approved || !isCurrentMembershipKiosk(account)) return null;
  return account;
}
