import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionAccountFromCookies } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import ProcessArchiveActions from "@/components/practice/ProcessArchiveActions";

export default async function TemplateArchivePage() {
  const account = await getSessionAccountFromCookies();
  if (!account?.is_admin || !account.is_approved) redirect("/");
  const templates = await prisma.libraryCaseProfile.findMany({
    where: { archived_at: { not: null } }, orderBy: { title: "asc" }, select: { id: true, title: true },
  });
  return <main>
    <Link href="/admin/practice-processes">Zentrale Arbeitsprozessvorlagen</Link>
    <h1>Archiv der Arbeitsprozessvorlagen</h1>
    {templates.length ? <ul>{templates.map(({ id, title }) => <li key={id}>
      <h2>{title}</h2><ProcessArchiveActions kind="template" id={id} archived />
    </li>)}</ul> : <p>Keine archivierten Vorlagen.</p>}
  </main>;
}