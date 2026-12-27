CREATE TABLE "nfse_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"issuer_profile" jsonb,
	"environment" varchar(15) DEFAULT 'restricted' NOT NULL,
	"production_enabled_at" timestamp with time zone,
	"production_enabled_by" uuid,
	"production_sefin_digest" varchar(64),
	"production_sefin_checked_at" timestamp with time zone,
	"certificate_file" varchar(64),
	"certificate_password_sealed" text,
	"certificate_digest" varchar(64),
	"certificate_subject" text,
	"certificate_issuer" text,
	"certificate_valid_from" timestamp with time zone,
	"certificate_valid_to" timestamp with time zone,
	"certificate_saved_at" timestamp with time zone,
	"revocation_state" jsonb,
	"last_manual_backup_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nfse_settings_single_row" CHECK ("nfse_settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "taker_document" varchar(14);--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "taker_name" varchar(300);--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "service_amount" numeric(15, 2);--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "service_description" varchar(200);--> statement-breakpoint
ALTER TABLE "nfse_operations" ADD COLUMN "nfse_number" varchar(20);--> statement-breakpoint
CREATE INDEX "nfse_operation_contributor_issued_at" ON "nfse_operations" USING btree ("contributor_id","issued_at");--> statement-breakpoint
CREATE INDEX "nfse_operation_contributor_taker" ON "nfse_operations" USING btree ("contributor_id","taker_document");