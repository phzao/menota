ALTER TABLE "nfse_api_keys" ADD COLUMN "kind" varchar(16) DEFAULT 'integration' NOT NULL;--> statement-breakpoint
ALTER TABLE "nfse_api_keys" ADD COLUMN "permissions" jsonb DEFAULT '["issue","cancel"]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "nfse_api_key_single_panel" ON "nfse_api_keys" USING btree ("kind") WHERE "nfse_api_keys"."kind" = 'panel';