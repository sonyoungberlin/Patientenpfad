import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionAccountFromCookies } from "@/lib/auth";
import { listCheckpointsFromLib, listCaseProfilesFromLib } from "@/lib/practiceProcesses";
import { processCategories } from "@/lib/practiceProcesses/processCategories";
import ProcessListFilter from "@/components/practice/ProcessListFilter";
import ProcessArchiveActions from "@/components/practice/ProcessArchiveActions";

export default async function AdminPracticeProcessesPage() {
  const account = await getSessionAccountFromCookies();
  if (!account || !account.is_approved || !account.is_admin) {
    redirect("/");
  }

  const [checkpoints, profiles] = await Promise.all([
    listCheckpointsFromLib(),
    listCaseProfilesFromLib(),
  ]);

  return (
    <main style={{ display: "grid", gap: "2rem", maxWidth: "var(--main-max-width)" }}>
      <section>
        <h1>Arbeitsprozesse</h1>
        <p className="text-muted" style={{ marginTop: 0 }}>
          Zentrale Redaktion für Checkpoints und Arbeitsprozessvorlagen.
        </p>
      </section>

      <section style={{ display: "grid", gap: "0.75rem" }}>
        <h2 style={{ marginBottom: 0 }}>Checkpoints</h2>
        <Link
          href="/admin/practice-processes/checkpoints"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <article className="card" style={{ display: "grid", gap: "0.4rem" }}>
            <strong>Alle Checkpoints</strong>
            <span className="text-small text-muted">
              {checkpoints.length} {checkpoints.length === 1 ? "Checkpoint" : "Checkpoints"} in der Bibliothek
            </span>
          </article>
        </Link>
      </section>

      <section style={{ display: "grid", gap: "0.75rem" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "1rem" }}>
          <h2 style={{ marginBottom: 0 }}>Zentrale Arbeitsprozessvorlagen</h2>
          <Link href="/admin/practice-processes/new" className="text-small">
            + Neue Arbeitsprozessvorlage
          </Link>
          <Link href="/admin/practice-processes/archive" className="text-small">Archiv</Link>
        </div>
        <ProcessListFilter empty="Noch keine Arbeitsprozessvorlagen angelegt." rows={profiles.map((profile) => ({
          id: profile.id, title: profile.title, description: profile.description, categories: processCategories(profile.checkpointRefs),
          content: (
          <div key={profile.id} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "0.5rem", alignItems: "center" }}>
            <Link
              href={`/admin/practice-processes/${profile.id}`}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <article className="card" style={{ display: "grid", gap: "0.4rem" }}>
                <strong>{profile.title}</strong>
                {profile.description && (
                  <p className="text-small text-muted" style={{ margin: 0 }}>
                    {profile.description}
                  </p>
                )}
                <span className="text-small text-muted">
                  {profile.checkpointRefs.length}{" "}
                  {profile.checkpointRefs.length === 1 ? "Checkpoint" : "Checkpoints"}
                </span>
              </article>
            </Link>
            <div style={{ display: "grid", gap: "0.5rem" }}><Link
              href={`/admin/practice-processes/new?copyFrom=${profile.id}`}
              className="text-small text-muted"
            >
              Duplizieren
            </Link><ProcessArchiveActions kind="template" id={profile.id} /></div>
          </div>
          ),
        }))} />
      </section>
    </main>
  );
}

