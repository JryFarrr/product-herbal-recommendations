CREATE TABLE "competitor_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"snapshot_date" timestamp NOT NULL,
	"seller_count" integer NOT NULL,
	"pulled_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_scores" ADD COLUMN "opportunity_score" real;--> statement-breakpoint
ALTER TABLE "product_scores" ADD COLUMN "opportunity_rank" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "price_range" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "specificity" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "processing" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "form" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "certification" text;--> statement-breakpoint
ALTER TABLE "competitor_snapshots" ADD CONSTRAINT "competitor_snapshots_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;