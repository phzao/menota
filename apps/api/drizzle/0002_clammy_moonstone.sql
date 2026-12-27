CREATE TABLE "nfse_dps_environment_counters" (
	"contributor_id" uuid NOT NULL,
	"environment" varchar(15) NOT NULL,
	"series" varchar(5) NOT NULL,
	"next_number" bigint NOT NULL,
	CONSTRAINT "nfse_dps_environment_counters_pk" PRIMARY KEY("contributor_id","environment","series")
);
--> statement-breakpoint
DROP INDEX "nfse_event_operation_type_unique";--> statement-breakpoint
DROP INDEX "nfse_operation_dps_unique";--> statement-breakpoint
ALTER TABLE "nfse_events" ADD COLUMN "transmit_certificate_digest" varchar(64);--> statement-breakpoint
ALTER TABLE "nfse_events" ADD COLUMN "discard_reason" varchar(32);--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "transmit_certificate_digest" varchar(64);--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "discard_reason" varchar(32);--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_event_active_operation_type_unique" ON "nfse_events" USING btree ("operation_id","event_type") WHERE "nfse_events"."state" <> 'discarded';--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_operation_environment_dps_unique" ON "nfse_operations" USING btree ("environment","dps_id");