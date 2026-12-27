CREATE TABLE "nfse_api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_id" varchar(40) NOT NULL,
	"secret_mac" varchar(64) NOT NULL,
	"secret_version" varchar(30) NOT NULL,
	"contributor_ids" jsonb NOT NULL,
	"is_operator" boolean NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nfse_api_keys_key_id_unique" UNIQUE("key_id")
);
--> statement-breakpoint
CREATE TABLE "nfse_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operation_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"owner" uuid NOT NULL,
	"http_status" integer,
	"government_code" varchar(60),
	"outcome" varchar(25),
	"category" varchar(25),
	"follow_up" varchar(25),
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "nfse_contributors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cnpj" varchar(14) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nfse_contributors_cnpj_unique" UNIQUE("cnpj")
);
--> statement-breakpoint
CREATE TABLE "nfse_dps_counters" (
	"contributor_id" uuid NOT NULL,
	"series" varchar(5) NOT NULL,
	"next_number" bigint NOT NULL,
	CONSTRAINT "nfse_dps_counters_contributor_id_series_pk" PRIMARY KEY("contributor_id","series")
);
--> statement-breakpoint
CREATE TABLE "nfse_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operation_id" uuid NOT NULL,
	"contributor_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"access_key" varchar(60) NOT NULL,
	"event_type" varchar(6) NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"state" varchar(25) NOT NULL,
	"signed_xml" text,
	"signed_xml_hash" varchar(64),
	"event_xml" text,
	"attempt_number" integer NOT NULL,
	"lease_owner" uuid,
	"lease_expires_at" timestamp with time zone,
	"reconciliation_count" integer NOT NULL,
	"next_reconciliation_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nfse_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contributor_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"client_idempotency_key" varchar(128) NOT NULL,
	"request_sha256" varchar(64) NOT NULL,
	"replaces_operation_id" uuid,
	"series" varchar(5) NOT NULL,
	"dps_number" varchar(15) NOT NULL,
	"dps_id" varchar(60) NOT NULL,
	"layout" varchar(80) NOT NULL,
	"environment" varchar(15) NOT NULL,
	"state" varchar(25) NOT NULL,
	"signed_xml" text,
	"signed_xml_sha256" varchar(64),
	"nfse_xml" text,
	"nfse_access_key" varchar(60),
	"government_code" varchar(60),
	"last_category" varchar(30),
	"attempt_number" integer NOT NULL,
	"lease_owner" uuid,
	"lease_expires_at" timestamp with time zone,
	"reconciliation_count" integer NOT NULL,
	"next_reconciliation_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nfse_resolutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operation_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"outcome" varchar(25) NOT NULL,
	"evidence" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_attempt_number_unique" ON "nfse_attempts" USING btree ("operation_id","attempt_number");--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_event_operation_type_unique" ON "nfse_events" USING btree ("operation_id","event_type");--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_event_api_key_idempotency_unique" ON "nfse_events" USING btree ("api_key_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_operation_idempotency_unique" ON "nfse_operations" USING btree ("api_key_id","client_idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_operation_dps_unique" ON "nfse_operations" USING btree ("dps_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_operation_replaces_unique" ON "nfse_operations" USING btree ("replaces_operation_id");