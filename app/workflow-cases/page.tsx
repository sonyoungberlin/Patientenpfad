import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionAccountFromCookies } from "@/lib/auth";
import { canAccessWorkflowCases, getCurrentPracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { getWorkflowOwnershipFilter } from "@/lib/workflow/scope";
import { getWorkflowTopic, isWorkflowTopicId } from "@/lib/workflow/processCatalog";
import { isProcessPointStatus, isValidProcessSnapshot, type ProcessPointStatus } from "@/lib/workflow/types";
import { isPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { isPracticeWorkflowDraftSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { listCaseProfilesFromLib } from "@/lib/practiceProcesses/caseProfileLibrary";
import { processCategories } from "@/lib/practiceProcesses/processCategories";
import { listActiveCatalogEntries, readProcessListSources } from "@/lib/practiceCatalog/query";
import { isInternalProtocolWorkflowSnapshot } from "@/lib/workflow/internalProtocol/workflowAdapter";
import type { WorkflowCasesExportReference } from "@/lib/workflow/workflowCasesExportTypes";
import {
  deriveSessionStatus,
  sessionStatusLabel,
  deriveInternalProtocolSessionStatus,
  internalProtocolSessionStatusLabel,
} from "@/lib/workflow/internalProtocol/sessionStatus";
import WorkflowCasesListClient from "./WorkflowCasesListClient";

export default async function WorkflowCasesPage() {
  const account = await getSessionAccountFromCookies();
  if (!account || !account.is_approved) {
    redirect("/");
  }
  if (!canAccessWorkflowCases(account)) {
    redirect("/dashboard");
  }
  const role = getCurrentPracticeRole(account);
  const canManagePracticeCases = role === "OWNER" || role === "ADMIN";

  const sessions = await prisma.workflowSession.findMany({
    where: {
      ...getWorkflowOwnershipFilter(account),
      internal_saved_at: { not: null },
      archived_at: null,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      updatedAt: true,
      title: true,
      process_snapshot: true,
      case_profile_id: true,
      owner_practice_id: true,
      source_catalog_entry_id: true,
    },
  });

  const practiceId = account.current_practice?.id ?? null;
  const [profiles, catalogEntries] = practiceId && canManagePracticeCases
    ? await Promise.all([listCaseProfilesFromLib(), listActiveCatalogEntries(practiceId)])
    : [[], []];
  const practiceSessions = canManagePracticeCases ? sessions.filter(
    (session) =>
      session.owner_practice_id === practiceId &&
      session.case_profile_id !== null &&
      isPracticeWorkflowDraftSnapshot(session.process_snapshot),
  ) : [];
  const sessionByProfile = new Map([...practiceSessions].reverse().map((session) => [session.case_profile_id!, session]));
  const practiceSessionIds = new Set(profiles.flatMap((profile) => {
    const session = sessionByProfile.get(profile.id);
    return session ? [session.id] : [];
  }));
  const revisionSources = practiceId ? await readProcessListSources(practiceId, [...new Set(practiceSessions.flatMap((session) =>
    session.source_catalog_entry_id ? [session.source_catalog_entry_id] : [],
  ))]) : new Map();
  const catalogByProfile = new Map(
    catalogEntries.map((entry) => [entry.source_case_profile_id, entry]),
  );
  const practiceItems = profiles.map((profile) => {
    const workingSession = sessionByProfile.get(profile.id);
    const catalogEntry = catalogByProfile.get(profile.id);
    const revisionId = workingSession?.source_catalog_entry_id;
    const source = revisionId ? revisionSources.get(revisionId) : undefined;
    const latestDate = workingSession?.updatedAt ?? catalogEntry?.updatedAt ?? new Date(0);
    const exportRef: WorkflowCasesExportReference = workingSession
      ? { type: "practice-case-session", id: workingSession.id, profileId: profile.id }
      : catalogEntry
        ? { type: "catalog-entry", id: catalogEntry.id, profileId: profile.id }
        : { type: "practice-profile", id: profile.id };
    return {
      id: profile.id,
      createdAt: latestDate.getTime() === 0 ? null : latestDate.toISOString().slice(0, 10),
      updatedAt: latestDate.getTime() === 0 ? null : latestDate.toISOString().slice(0, 10),
      title: profile.title,
      topicTitle: profile.title,
      role: null,
      pointCount: workingSession && isPracticeWorkflowDraftSnapshot(workingSession.process_snapshot)
        ? workingSession.process_snapshot.checkpoints.length
        : profile.checkpointRefs.length,
      href: null,
      kind: "practice-case" as const,
      categories: processCategories(profile.checkpointRefs),
      description: profile.description,
      sessionStatus: workingSession ? revisionId ? "Überarbeitung läuft" : "Entwurf" : catalogEntry ? "Veröffentlicht" : "Noch nicht begonnen",
      draftOrigin: workingSession ? source && revisionId ? { id: revisionId, label: `${source.title} · Fassung ${source.version}` } : { label: revisionId ? "Ausgangsfassung nicht verfügbar" : `Zentrale Vorlage: ${profile.title}` } : undefined,
      publishedVersion: catalogEntry ? { id: catalogEntry.id, version: catalogEntry.version } : undefined,
      profileId: profile.id,
      workingSessionId: workingSession?.id ?? null,
      exportRef,
    };
  });

  const items = [
    ...practiceItems,
    ...sessions.filter((session) =>
      !practiceSessionIds.has(session.id) &&
      (canManagePracticeCases || !isPracticeWorkflowSnapshot(session.process_snapshot)),
    ).map((s) => {
    // Neuer Practice-Workflow
    if (isPracticeWorkflowSnapshot(s.process_snapshot)) {
      const status = deriveSessionStatus(s.process_snapshot);
      return {
        id: s.id,
        createdAt: s.createdAt.toISOString().slice(0, 10),
        updatedAt: s.updatedAt.toISOString().slice(0, 10),
        title: s.title,
        topicTitle: s.process_snapshot.caseProfileTitle,
        role: null,
        pointCount: s.process_snapshot.checkpoints.length,
        href: null,
        kind: "practice-workflow" as const,
        sessionStatus: sessionStatusLabel(status),
        exportRef: { type: "session" as const, id: s.id, kind: "practice-workflow" as const },
      };
    }
    // Älteres InternalProtocol (explizite Typerkennung)
    if (isInternalProtocolWorkflowSnapshot(s.process_snapshot)) {
      const ipStatus = deriveInternalProtocolSessionStatus(s.process_snapshot);
      return {
        id: s.id,
        createdAt: s.createdAt.toISOString().slice(0, 10),
        updatedAt: s.updatedAt.toISOString().slice(0, 10),
        title: s.title,
        topicTitle: "Patienten ohne Termin",
        role: null,
        pointCount: s.process_snapshot.checkpoints.length,
        href: `/workflow-cases/${s.id}/protocol` as string | null,
        kind: "internal-protocol" as const,
        sessionStatus: internalProtocolSessionStatusLabel(ipStatus),
        exportRef: { type: "session" as const, id: s.id, kind: "internal-protocol" as const },
      };
    }
    // Klinischer Workflow
    const snapshot = isValidProcessSnapshot(s.process_snapshot) ? s.process_snapshot : null;
    const topicTitle =
      snapshot && isWorkflowTopicId(snapshot.topicId)
        ? getWorkflowTopic(snapshot.topicId).title
        : null;
    const role = snapshot?.role ?? null;
    const pointCount = snapshot?.processPoints.length ?? 0;
    return {
      id: s.id,
      createdAt: s.createdAt.toISOString().slice(0, 10),
      updatedAt: s.updatedAt.toISOString().slice(0, 10),
      title: s.title,
      topicTitle,
      role,
      pointCount,
      href: `/workflow-cases/${s.id}` as string | null,
      kind: "clinical" as const,
      ...(snapshot
        ? {
            exportRef: { type: "session" as const, id: s.id, kind: "clinical" as const },
            clinicalPointStatuses: Array.from(new Set<ProcessPointStatus>([
              ...snapshot.processPoints.map((point) => point.status),
              ...(snapshot.m3Checkpoints ?? []).map((checkpoint) => checkpoint.status),
            ].filter(isProcessPointStatus))),
          }
        : {}),
    };
    }),
  ];

  return (
    <main style={{ display: "grid", gap: "1rem" }}>
      <section>
        <h1>Arbeitsprozesse</h1>
        {canManagePracticeCases && <Link href="/workflow-cases/internal-protocol/new">Neuer Arbeitsprozess</Link>}
        {role === "OWNER" && <p><Link href="/practice/catalog/archive">Archiv</Link></p>}
        <p className="text-muted">
          Musterprozesse strukturiert dokumentieren.
        </p>
      </section>

      {items.length === 0 ? (
        <p className="text-muted">Noch keine Sitzungen gespeichert.</p>
      ) : (
        <WorkflowCasesListClient items={items} canArchive={role === "OWNER"} />
      )}
    </main>
  );
}
