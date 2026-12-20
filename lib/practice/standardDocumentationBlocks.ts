import { FINDING_REVIEW_STANDARD_KEY } from "@/lib/practice/findingReviewStandard";
import { FUNCTIONAL_SUPPORT_STANDARD_KEY } from "@/lib/practice/functionalSupportStandard";
import { geriatricCheckTemplateId } from "@/lib/practice/geriatricCheckStandard";

export function isCentralStandardDocumentationBlockId(id: string, practiceId: string): boolean {
  return id.startsWith(`standard_${FINDING_REVIEW_STANDARD_KEY}_${practiceId}_`) ||
    id.startsWith(`standard_${FUNCTIONAL_SUPPORT_STANDARD_KEY}_${practiceId}_`) ||
    id.startsWith(`${geriatricCheckTemplateId(practiceId)}_`);
}