import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentPracticeRole, requirePracticeCatalogAccessFromCookies } from "@/lib/authz";
import { getCatalogOwnershipFilter } from "@/lib/practiceCatalog/scope";
import { listActiveCatalogEntries, readProcessListSources } from "@/lib/practiceCatalog/query";
import ProcessListFilter from "@/components/practice/ProcessListFilter";

export default async function PracticeCatalogPage() {
  const account = await requirePracticeCatalogAccessFromCookies();
  if (!account) redirect("/dashboard");

  const filter = getCatalogOwnershipFilter(account);
  const entries = filter ? await listActiveCatalogEntries(filter.practice_id) : [];
  const sources = filter ? await readProcessListSources(filter.practice_id, entries.map((entry) => entry.id)) : new Map();

  return (
    <main style={{ padding: "2rem", maxWidth: "56rem", margin: "0 auto" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1rem", marginBottom: "1.5rem" }}>
        <h1 style={{ margin: 0 }}>Prozessbibliothek</h1>
        <Link href="/workflow-cases" style={{ marginLeft: "auto", fontSize: "0.9rem" }}>
          ← Arbeitsprozesse
        </Link>
        <Link href="/practice/chains" style={{ fontSize: "0.9rem" }}>
          Prozessketten
        </Link>
        <Link href="/practice/checkpoint-definitions" style={{ fontSize: "0.9rem" }}>
          Checkpoint-Definitionen
        </Link>
        {getCurrentPracticeRole(account) === "OWNER" && <Link href="/practice/catalog/archive">Archiv</Link>}
      </div>

      {!filter && (
        <p className="text-muted">
          Kein Praxiskontext vorhanden. Bitte melden Sie sich als Praxismitglied an.
        </p>
      )}

      {filter && <ProcessListFilter empty="Noch keine Arbeitsprozesse veröffentlicht." rows={entries.map((entry) => ({
        id: entry.id, title: entry.title, description: entry.description,
        categories: sources.get(entry.id)?.categories,
        content: (
              <Link
                href={`/practice/catalog/${entry.id}`}
                className="card"
                style={{
                  display: "block",
                  padding: "1rem 1.25rem",
                  textDecoration: "none",
                  color: "inherit",
                }}
              >
                <div style={{ display: "flex", alignItems: "baseline", gap: "0.5rem" }}>
                  <strong>{entry.title}</strong>
                  <span className="text-muted text-small">
                    Fassung {entry.version} · Veröffentlicht am {entry.published_at.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}
                  </span>
                </div>
                {entry.description && (
                  <p className="text-small text-muted" style={{ margin: "0.25rem 0 0" }}>
                    {entry.description}
                  </p>
                )}
              </Link>
        ),
      }))} />}
    </main>
  );
}
