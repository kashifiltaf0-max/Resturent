ALTER TABLE "app"."restaurants" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "app"."restaurants" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "app"."restaurants" ADD COLUMN "website_url" text;--> statement-breakpoint
ALTER TABLE "app"."restaurants" ADD COLUMN "logo_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."restaurants" ADD COLUMN "cover_asset_id" uuid;
--> statement-breakpoint
ALTER TABLE "app"."restaurants"
  ADD CONSTRAINT "restaurants_logo_asset_id_assets_id_fk"
  FOREIGN KEY ("logo_asset_id") REFERENCES "app"."assets"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "app"."restaurants"
  ADD CONSTRAINT "restaurants_cover_asset_id_assets_id_fk"
  FOREIGN KEY ("cover_asset_id") REFERENCES "app"."assets"("id") ON DELETE SET NULL;
