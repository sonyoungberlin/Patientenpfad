"use client";

import Link from "next/link";
import InternalDocumentationLauncherForm from "@/components/InternalDocumentationLauncherForm";
import type { PracticeDocumentationBlockSummary } from "@/lib/practice/documentationBlocks";
import type { PracticeDocumentationTemplate } from "@/lib/practice/documentationTemplates";

export default function InternalDocumentationLauncher({
  practiceTemplates = [],
  availableBlocks = [],
}: {
  practiceTemplates?: PracticeDocumentationTemplate[];
  availableBlocks?: PracticeDocumentationBlockSummary[];
}) {
  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
      <section aria-labelledby="medical-assistant-entry">
        <h2 id="medical-assistant-entry">Medizinische Dokumentationsassistenz</h2>
        <p className="text-muted">
          Technischer Pilot mit ausschließlich synthetischen Testdaten. Nicht für echte Patientendokumentationen verwenden.
        </p>
        <Link href="/cases/internal-documentation/medical-assistant" className="btn-secondary">
          Medizinische Dokumentationsassistenz öffnen
        </Link>
        <Link href="/cases/internal-documentation/medical-assistant-preview" className="btn-secondary">
          Katalog-Entwicklungsvorschau öffnen
        </Link>
      </section>
      <InternalDocumentationLauncherForm
        endpoint="/api/internal-documentation"
        practiceTemplates={practiceTemplates}
        availableBlocks={availableBlocks}
        patientReferenceHint="Verwenden Sie nach Möglichkeit Ihre interne Praxisreferenz und keine unnötigen personenbezogenen Angaben."
        submitLabel="Starten"
      />
    </div>
  );
}