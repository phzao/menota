CREATE TABLE "nfse_restores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restored_at" timestamp with time zone DEFAULT now() NOT NULL,
	"backup_created_at" timestamp with time zone NOT NULL,
	"numbering_decision" varchar(16),
	"decided_series" varchar(5),
	"decided_at" timestamp with time zone,
	"decided_by" uuid
);
--> statement-breakpoint
ALTER TABLE "nfse_settings" ADD COLUMN "dps_series" varchar(5) DEFAULT '1' NOT NULL;