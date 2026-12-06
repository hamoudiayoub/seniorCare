-- Doses are identified by their wall-clock slot (treatment, local date, local time) rather than by
-- their UTC instant, so that instants can be re-derived after a tz database update
-- (Morocco returned to GMT on 2026-09-20, IANA tzdata 2026c).
DROP INDEX "doses_slot_uq";--> statement-breakpoint
-- A runtime with stale tz rules may have materialised one slot twice. Keep the dose that was acted
-- upon, otherwise the oldest one.
DELETE FROM "doses" AS d
USING "doses" AS o
WHERE d."treatment_id" = o."treatment_id"
  AND d."local_date" = o."local_date"
  AND d."local_time" = o."local_time"
  AND d."id" <> o."id"
  AND d."status" = 'PENDING'
  AND (o."status" <> 'PENDING' OR o."created_at" < d."created_at" OR (o."created_at" = d."created_at" AND o."id" < d."id"));--> statement-breakpoint
CREATE UNIQUE INDEX "doses_wall_slot_uq" ON "doses" USING btree ("treatment_id","local_date","local_time");--> statement-breakpoint
CREATE INDEX "doses_treatment_time_idx" ON "doses" USING btree ("treatment_id","scheduled_at");
