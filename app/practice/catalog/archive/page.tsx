import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentPracticeRole, requirePracticeCatalogAccessFromCookies } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import ProcessArchiveActions from "@/components/practice/ProcessArchiveActions";
import { isPracticeWorkflowDraftSnapshot, isPublishedPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";

export default async function PracticeProcessArchivePage() {
  const account = await requirePracticeCatalogAccessFromCookies();
  const practiceId = account?.current_practice?.id;
  if (!account || !practiceId || getCurrentPracticeRole(account) !== "OWNER") redirect("/practice/catalog");
  const [sessions, entries, otherVersions] = await Promise.all([
    prisma.workflowSession.findMany({ where: { owner_practice_id: practiceId, archived_at: { not: null } }, orderBy: { title: "asc" }, select: { id: true, title: true, process_snapshot: true } }),
    prisma.practiceCatalogEntry.findMany({ where: { practice_id: practiceId, archived_at: { not: null } }, orderBy: [{ title: "asc" }, { version: "desc" }], select: { id: true, title: true, version: true, snapshot: true } }),
    prisma.practiceCatalogEntry.findMany({ where: { practice_id: practiceId, archived_at: null, OR: [{ is_catalog_active: false }, { is_current_version: false }] }, orderBy: [{ title: "asc" }, { version: "desc" }], select: { id: true, title: true, version: true, snapshot: true } }),
  ]);
  const drafts = sessions.filter(({ process_snapshot }) => isPracticeWorkflowDraftSnapshot(process_snapshot));
  const published = entries.filter(({ snapshot }) => isPublishedPracticeWorkflowSnapshot(snapshot));
  const prior = otherVersions.filter(({ snapshot }) => isPublishedPracticeWorkflowSnapshot(snapshot));
  return <main>
    <Link href="/practice/catalog">Prozessbibliothek</Link>
    <h1>Archiv der Arbeitsprozesse</h1>
    <section>
      <h2>Entwürfe</h2>
      {drafts.length ? <ul>{drafts.map(({ id, title }) => <li key={id}>
        <strong>{title ?? "Entwurf ohne Titel"}</strong><ProcessArchiveActions kind="draft" id={id} archived />
      </li>)}</ul> : <p>Keine archivierten Entwürfe.</p>}
    </section>
    <section>
      <h2>Veröffentlichte Fassungen</h2>
      {published.length ? <ul>{published.map(({ id, title, version }) => <li key={id}>
        <Link href={`/practice/catalog/${id}`}>{title} (Fassung {version})</Link><ProcessArchiveActions kind="published" id={id} archived />
      </li>)}</ul> : <p>Keine archivierten Fassungen.</p>}
    </section>
    {prior.length > 0 && <section>
      <h2>Ältere und deaktivierte Fassungen außerhalb des Archivs</h2>
      <ul>{prior.map(({ id, title, version }) => <li key={id}>
        <Link href={`/practice/catalog/${id}`}>{title} (Fassung {version})</Link><ProcessArchiveActions kind="published" id={id} />
      </li>)}</ul>
    </section>}
  </main>;
}