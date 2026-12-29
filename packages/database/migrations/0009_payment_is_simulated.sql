ALTER TABLE "app"."payments" ADD COLUMN "is_simulated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Backfill: every payment already recorded through the simulated adapter is stamped, so the flag
-- is true for the history as well as for new rows. This is the only write this migration makes to
-- existing data, and it is derived from a column that has not changed meaning.
UPDATE "app"."payments" SET "is_simulated" = true WHERE "provider" = 'simulated';
