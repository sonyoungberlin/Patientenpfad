BEGIN;

ALTER TYPE "QuestionnaireArtifactType" ADD VALUE 'XML_PATIENTENBRIEF';
ALTER TYPE "QuestionnaireArtifactType" ADD VALUE 'XML_FACHARZTBRIEF';

ALTER TABLE "QuestionnaireArtifactDelivery"
  DROP CONSTRAINT "QuestionnaireArtifactDelivery_session_id_fkey";

ALTER TABLE "QuestionnaireArtifactDelivery"
  ADD CONSTRAINT "QuestionnaireArtifactDelivery_session_id_fkey"
  FOREIGN KEY ("session_id")
  REFERENCES "PatientQuestionnaireSession"("id")
  ON DELETE CASCADE
  ON UPDATE CASCADE;

COMMIT;
