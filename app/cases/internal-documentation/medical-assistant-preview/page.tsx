import { redirect } from "next/navigation";
import MedicalDocumentationAssistant from "@/components/medicalDocumentation/MedicalDocumentationAssistant";
import { requireInternalDocumentationAccessFromCookies } from "@/lib/authz";
import centralMedicalCatalog from "@/lib/medicalDocumentation/catalogs/central-medical-documentation-v0.2.0.json";
import { validateMedicalCatalog } from "@/lib/medicalDocumentation/validateCatalog";

export const dynamic = "force-dynamic";

export default async function MedicalDocumentationAssistantPreviewPage() {
  const account = await requireInternalDocumentationAccessFromCookies();
  if (!account?.current_practice) redirect("/");

  const validation = validateMedicalCatalog(centralMedicalCatalog);
  if (!validation.ok) {
    throw new Error(
      `Medizinischer Entwicklungskatalog ist ungültig: ${validation.issues.map(({ path, message }) => `${path}: ${message}`).join("; ")}`,
    );
  }
  if (validation.value.isSynthetic || validation.value.clinicalReviewStatus !== "not_reviewed") {
    throw new Error("Die Entwicklungsvorschau darf ausschließlich ungeprüfte zentrale Entwurfskataloge anzeigen.");
  }

  return <MedicalDocumentationAssistant catalog={validation.value} developmentPreview />;
}
