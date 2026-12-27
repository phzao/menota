ALTER TABLE "nfse_resolutions" ADD COLUMN "event_id" uuid;--> statement-breakpoint
CREATE INDEX "nfse_resolution_operation" ON "nfse_resolutions" USING btree ("operation_id");--> statement-breakpoint
CREATE INDEX "nfse_resolution_event" ON "nfse_resolutions" USING btree ("event_id");