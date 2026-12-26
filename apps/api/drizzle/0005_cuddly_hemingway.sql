CREATE TABLE "nfse_service_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contributor_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"national_tax_code" varchar(6) NOT NULL,
	"nbs" varchar(9),
	"description" varchar(2000) NOT NULL,
	"provided_at_municipality_code" varchar(7) NOT NULL,
	"iss_taxation" varchar(1) NOT NULL,
	"iss_withheld" varchar(1) NOT NULL,
	"total_tax_percentage" varchar(5),
	"total_tax_indicator" varchar(1),
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "nfse_service_template_contributor" ON "nfse_service_templates" USING btree ("contributor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_service_template_active_name" ON "nfse_service_templates" USING btree ("contributor_id","name") WHERE "nfse_service_templates"."active";