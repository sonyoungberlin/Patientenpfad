BEGIN;

UPDATE "GoogleCalendarSelection"
SET "summary" = 'Google-Kalender'
WHERE "summary" <> 'Google-Kalender';

UPDATE "PracticePlanningResourceMapping" AS mapping
SET "display_name" = 'Google-Kalender'
FROM "PracticePlanningSource" AS source
WHERE source."id" = mapping."source_id"
  AND source."practice_id" = mapping."practice_id"
  AND source."provider" = 'GOOGLE_CALENDAR'::"PlanningProvider"
  AND mapping."display_name" <> 'Google-Kalender';

COMMIT;