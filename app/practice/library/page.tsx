import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentPracticeRole, requirePracticeChainRunnerAccessFromCookies } from "@/lib/authz";
import { getCatalogOwnershipFilter } from "@/lib/practiceCatalog/scope";
import { listActivePublishedCatalogEntries } from "@/lib/practiceCatalog/query";
import { readCaseProfilesById } from "@/lib/practiceProcesses/caseProfileLibrary";
import { processCategories } from "@/lib/practiceProcesses/processCategories";
import ProcessListFilter from "@/components/practice/ProcessListFilter";

export default async function PracticeLibraryPage() {
  const account = await requirePracticeChainRunnerAccessFromCookies();
  if (!account || getCurrentPracticeRole(account) !== "USER") redirect("/dashboard");

  const scope = getCatalogOwnershipFilter(account);
  if (!scope) redirect("/dashboard");

  const entries = await listActivePublishedCatalogEntries(scope.practice_id);
  const profiles = await readCaseProfilesById(entries.map((entry) => entry.snapshot.caseProfileId));

  return (
    <main style={{ padding: "2rem", maxWidth: "56rem", margin: "0 auto" }}>
      <Link href="/workflow-cases" className="text-small text-muted">← Arbeitsprozesse</Link>
      <h1>Prozessbibliothek</h1>
      <ProcessListFilter empty="Derzeit sind keine Arbeitsprozesse veröffentlicht." rows={entries.map((entry) => ({
        id: entry.id, title: entry.snapshot.caseProfileTitle, description: entry.description,
        categories: processCategories(profiles.get(entry.snapshot.caseProfileId)?.checkpointRefs ?? [], entry.snapshot.checkpoints.map(({ checkpointId }) => checkpointId)),
        content: (
              <Link
                href={`/practice/library/${entry.id}`}
                className="card"
                style={{ display: "block", padding: "1rem 1.25rem", textDecoration: "none", color: "inherit" }}
              >
                <strong>{entry.snapshot.caseProfileTitle}</strong>
                <span className="text-small text-muted" style={{ display: "block", marginTop: "0.25rem" }}>
                  {entry.snapshot.checkpoints.length} Praxisstandards
                  {entry.version && <> · Fassung {entry.version}</>}
                </span>
              </Link>
        ),
      }))} />
    </main>
  );
}