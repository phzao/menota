ALTER TABLE "nfse_contributors" RENAME COLUMN "cnpj" TO "document";--> statement-breakpoint
ALTER TABLE "nfse_contributors" DROP CONSTRAINT "nfse_contributors_cnpj_unique";--> statement-breakpoint
ALTER TABLE "nfse_contributors" ADD COLUMN "document_type" varchar(4) DEFAULT 'cnpj' NOT NULL;--> statement-breakpoint
ALTER TABLE "nfse_contributors" ADD CONSTRAINT "nfse_contributors_document_unique" UNIQUE("document");