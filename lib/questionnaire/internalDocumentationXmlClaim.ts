import type { Prisma } from "@prisma/client";
import { QuestionnaireArtifactType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export function getInternalDocumentationVariantDeliveryType(
  outputVariantId: string,
): QuestionnaireArtifactType | null {
  if (outputVariantId === "patientenbrief") {
    return QuestionnaireArtifactType.XML_PATIENTENBRIEF;
  }
  if (outputVariantId === "facharztbrief") {
    return QuestionnaireArtifactType.XML_FACHARZTBRIEF;
  }
  return null;
}

export function getInternalDocumentationOutputVariantId(
  artifactType: QuestionnaireArtifactType,
): string | null {
  if (artifactType === QuestionnaireArtifactType.XML_PATIENTENBRIEF) {
    return "patientenbrief";
  }
  if (artifactType === QuestionnaireArtifactType.XML_FACHARZTBRIEF) {
    return "facharztbrief";
  }
  return null;
}

type InternalDocumentationXmlDeliveryClient = Pick<
  Prisma.TransactionClient,
  "questionnaireArtifactDelivery" | "patientQuestionnaireSession"
>;

export async function claimInternalDocumentationXml(
  sessionId: string,
  claimedAt = new Date(),
  additionalEligibility: Prisma.PatientQuestionnaireSessionWhereInput[] = [],
): Promise<boolean> {
  const result = await prisma.patientQuestionnaireSession.updateMany({
    where: {
      AND: [
        {
          id: sessionId,
          status: "completed",
          deleted_at: null,
          session_kind: "internal_documentation",
          auto_xml_download_claimed_at: null,
        },
        ...additionalEligibility,
      ],
    },
    data: { auto_xml_download_claimed_at: claimedAt },
  });

  return result.count === 1;
}

export async function claimInternalDocumentationVariantXml(
  sessionId: string,
  outputVariantId: string,
  expectedVariantIds: readonly string[],
  practiceId: string,
  claimedAt = new Date(),
  additionalEligibility: Prisma.PatientQuestionnaireSessionWhereInput[] = [],
): Promise<boolean> {
  if (!expectedVariantIds.includes(outputVariantId)) return false;
  const outputArtifactType = getInternalDocumentationVariantDeliveryType(outputVariantId);
  if (!outputArtifactType) return false;

  return prisma.$transaction(async (tx) => {
    let deliveryId: string | null = null;
    for (const variantId of expectedVariantIds) {
      const artifactType = getInternalDocumentationVariantDeliveryType(variantId);
      if (!artifactType) return false;
      const delivery = await tx.questionnaireArtifactDelivery.upsert({
        where: {
          session_id_artifact_type: {
            session_id: sessionId,
            artifact_type: artifactType,
          },
        },
        create: {
          session_id: sessionId,
          artifact_type: artifactType,
        },
        update: {},
        select: { id: true },
      });
      if (variantId === outputVariantId) deliveryId = delivery.id;
    }
    if (!deliveryId) return false;

    const claim = await tx.questionnaireArtifactDelivery.updateMany({
      where: {
        id: deliveryId,
        artifact_type: outputArtifactType,
        acknowledged_at: null,
        session: {
          is: {
            AND: [
              {
                id: sessionId,
                status: "completed",
                deleted_at: null,
                session_kind: "internal_documentation",
                auto_xml_download_claimed_at: null,
              },
              ...additionalEligibility,
            ],
          },
        },
      },
      data: { acknowledged_at: claimedAt },
    });
    if (claim.count !== 1) return false;

    await markInternalDocumentationVariantXmlComplete(
      tx,
      sessionId,
      expectedVariantIds,
      practiceId,
      claimedAt,
    );
    return true;
  });
}

export async function markInternalDocumentationVariantXmlComplete(
  client: InternalDocumentationXmlDeliveryClient,
  sessionId: string,
  expectedVariantIds: readonly string[],
  practiceId: string,
  claimedAt = new Date(),
): Promise<boolean> {
  if (expectedVariantIds.length === 0) return false;
  const expectedArtifactTypes = expectedVariantIds
    .map(getInternalDocumentationVariantDeliveryType)
    .filter(
      (artifactType): artifactType is QuestionnaireArtifactType =>
        artifactType !== null,
    );
  if (expectedArtifactTypes.length !== expectedVariantIds.length) {
    return false;
  }

  const acknowledgedDeliveries = await client.questionnaireArtifactDelivery.findMany({
    where: {
      session_id: sessionId,
      artifact_type: { in: expectedArtifactTypes },
      acknowledged_at: { not: null },
    },
    select: { artifact_type: true },
  });
  const acknowledgedIds = new Set(
    acknowledgedDeliveries
      .map(({ artifact_type }) => getInternalDocumentationOutputVariantId(artifact_type))
      .filter((id): id is string => id !== null),
  );
  if (!expectedVariantIds.every((id) => acknowledgedIds.has(id))) return false;

  await client.patientQuestionnaireSession.updateMany({
    where: {
      id: sessionId,
      owner_practice_id: practiceId,
      status: "completed",
      deleted_at: null,
      session_kind: "internal_documentation",
      auto_xml_download_claimed_at: null,
    },
    data: { auto_xml_download_claimed_at: claimedAt },
  });
  return true;
}
