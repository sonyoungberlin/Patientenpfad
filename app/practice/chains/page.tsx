import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePracticeCatalogAccessFromCookies, requirePracticeChainRunnerAccessFromCookies } from "@/lib/authz";
import { listPracticeChains } from "@/lib/practiceChains/service";
import { readProcessListSources } from "@/lib/practiceCatalog/query";
import ChainCreateForm from "./ChainCreateForm";
import ProcessListFilter from "@/components/practice/ProcessListFilter";

export default async function PracticeChainsPage() {
  const manager = await requirePracticeCatalogAccessFromCookies();
  const account = manager ?? await requirePracticeChainRunnerAccessFromCookies();
  if (!account || !account.current_practice) redirect("/dashboard");
  const canManage = Boolean(manager);
  const chains = (await listPracticeChains(account.current_practice.id)).filter((chain) => canManage || chain.status === "READY");
  const sources = await readProcessListSources(account.current_practice.id, [...new Set(chains.flatMap((chain) =>
    chain.definition.steps.flatMap((step) => step.catalogEntryId ? [step.catalogEntryId] : []),
  ))]);

  return (
    <main style={{ padding: "2rem", maxWidth: "64rem", margin: "0 auto", display: "grid", gap: "1.5rem" }}>
      <header>
        {canManage ? (
          <Link href="/practice/catalog" className="text-small text-muted">← Prozessbibliothek</Link>
        ) : (
          <Link href="/practice/library" className="text-small text-muted">← Prozessbibliothek</Link>
        )}
        <h1 style={{ marginBottom: "0.35rem" }}>Prozessketten</h1>
        <p className="text-muted" style={{ margin: 0 }}>
          {canManage
            ? "Verbinden Sie veröffentlichte Fassungen von Arbeitsprozessen. Entwürfe dürfen offene Stellen enthalten."
            : "Einsatzbereite Prozessketten Ihrer Praxis."}
        </p>
      </header>

      {canManage && <ChainCreateForm />}

      <ProcessListFilter empty="Keine Prozessketten verfügbar." rows={chains.map((chain) => ({
        id: chain.id, title: chain.name,
        description: chain.definition.steps.map((step) => sources.get(step.catalogEntryId ?? "")?.title).filter(Boolean).join(" · "),
        categories: [...new Set(chain.definition.steps.flatMap((step) => sources.get(step.catalogEntryId ?? "")?.categories ?? []))],
        content: (
            <article className="card" style={{ padding: "1rem 1.25rem" }}>
              <Link href={canManage ? `/practice/chains/${chain.id}` : `/practice/chains/${chain.id}/run`} style={{ color: "inherit", textDecoration: "none" }}>
                <strong>{chain.name}</strong>
                <span className="text-small text-muted" style={{ marginLeft: "0.75rem" }}>
                  {chain.status === "READY" ? "Einsatzbereit" : chain.status === "DEACTIVATED" ? "Deaktiviert" : "Entwurf"} · {chain.definition.steps.length} Schritte
                </span>
              </Link>
              {chain.status === "READY" && canManage && <Link href={`/practice/chains/${chain.id}/run`} className="text-small" style={{ marginLeft: "1rem" }}>Kette anwenden</Link>}
            </article>
        ),
      }))} />
    </main>
  );
}