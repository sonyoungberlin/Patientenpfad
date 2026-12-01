import { redirect } from "next/navigation";
import MedicalDocumentationAssistant from "@/components/medicalDocumentation/MedicalDocumentationAssistant";
import { requireInternalDocumentationAccessFromCookies } from "@/lib/authz";
import syntheticPilotCatalog from "@/lib/medicalDocumentation/catalogs/synthetic-pilot-v1.json";
import { validateMedicalCatalog } from "@/lib/medicalDocumentation/validateCatalog";

export const dynamic = "force-dynamic";

export default async function MedicalDocumentationAssistantPage() {
  const account = await requireInternalDocumentationAccessFromCookies();
  if (!account?.current_practice) redirect("/");

  const validation = validateMedicalCatalog(syntheticPilotCatalog);
  if (!validation.ok) {
    throw new Error(
      `Synthetischer Dokumentationskatalog ist ungültig: ${validation.issues.map(({ path, message }) => `${path}: ${message}`).join("; ")}`,
    );
  }
  if (!validation.value.isSynthetic) {
    throw new Error("Die Pilotroute darf ausschließlich synthetische Kataloge anzeigen.");
  }

  return <MedicalDocumentationAssistant catalog={validation.value} />;
}
