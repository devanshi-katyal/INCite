CREATE TABLE "analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"product_id" uuid,
	"profile_hash" text NOT NULL,
	"input_hash" text NOT NULL,
	"report" jsonb NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "citations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pmid" text NOT NULL,
	"doi" text,
	"title" text NOT NULL,
	"journal" text NOT NULL,
	"year" integer,
	"publication_types" text[] NOT NULL,
	"abstract" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "citations_pmid_unique" UNIQUE("pmid")
);
--> statement-breakpoint
CREATE TABLE "ingredient_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"citation_id" uuid NOT NULL,
	"concern" text NOT NULL,
	"effect" text NOT NULL,
	"claim_text" text NOT NULL,
	"plain_text" text NOT NULL,
	"sample_size" integer,
	"concentration" text,
	"duration_weeks" real,
	"population" text NOT NULL,
	"evidence_level" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ingredients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"canonical" text NOT NULL,
	"display_name" text NOT NULL,
	"slug" text NOT NULL,
	"synonyms" text[] DEFAULT '{}'::text[] NOT NULL,
	"role" text NOT NULL,
	"active_class" text,
	"is_curated_active" boolean DEFAULT false NOT NULL,
	"is_flagged" boolean DEFAULT false NOT NULL,
	"cosing_functions" text[] DEFAULT '{}'::text[] NOT NULL,
	"pubmed_terms" text[] DEFAULT '{}'::text[] NOT NULL,
	"last_researched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ingredients_canonical_unique" UNIQUE("canonical"),
	CONSTRAINT "ingredients_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_key" text NOT NULL,
	"brand" text,
	"name" text NOT NULL,
	"barcode" text,
	"image_url" text,
	"inci_raw" text NOT NULL,
	"source" text NOT NULL,
	"source_urls" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"confidence" text NOT NULL,
	"confirmed_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_product_key_unique" UNIQUE("product_key"),
	CONSTRAINT "products_barcode_unique" UNIQUE("barcode")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"ip_hash" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_ip_hash_day_pk" PRIMARY KEY("ip_hash","day")
);
--> statement-breakpoint
CREATE TABLE "rule_citations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_id" text NOT NULL,
	"citation_id" uuid,
	"supports" text,
	"quote" text,
	"researched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredient_claims" ADD CONSTRAINT "ingredient_claims_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredient_claims" ADD CONSTRAINT "ingredient_claims_citation_id_citations_id_fk" FOREIGN KEY ("citation_id") REFERENCES "public"."citations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_citations" ADD CONSTRAINT "rule_citations_citation_id_citations_id_fk" FOREIGN KEY ("citation_id") REFERENCES "public"."citations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analyses_lookup_idx" ON "analyses" USING btree ("kind","input_hash","profile_hash");--> statement-breakpoint
CREATE INDEX "ingredient_claims_ingredient_idx" ON "ingredient_claims" USING btree ("ingredient_id");--> statement-breakpoint
CREATE INDEX "rule_citations_rule_idx" ON "rule_citations" USING btree ("rule_id");