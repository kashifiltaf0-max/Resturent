CREATE TABLE "app"."assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text DEFAULT 'product_image' NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"checksum" text NOT NULL,
	"storage_path" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."branch_operating_hours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"opens_at" time,
	"closes_at" time,
	"is_closed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."branch_product_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"price" numeric(14, 4),
	"is_available" boolean DEFAULT true NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."branch_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"accepts_dine_in" boolean DEFAULT true NOT NULL,
	"accepts_takeaway" boolean DEFAULT true NOT NULL,
	"accepts_delivery" boolean DEFAULT false NOT NULL,
	"qr_ordering_enabled" boolean DEFAULT true NOT NULL,
	"require_table_session" boolean DEFAULT true NOT NULL,
	"auto_accept_orders" boolean DEFAULT false NOT NULL,
	"service_charge_rate" numeric(9, 6) DEFAULT '0' NOT NULL,
	"service_charge_taxable" boolean DEFAULT true NOT NULL,
	"menu_id" uuid,
	"receipt_footer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branch_settings_branch_id_unique" UNIQUE("branch_id")
);
--> statement-breakpoint
CREATE TABLE "app"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."dining_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"seating_area_id" uuid,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"seats" integer DEFAULT 2 NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."menu_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"menu_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"menu_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"price_override" numeric(14, 4),
	"is_visible" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."menu_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"menu_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"note" text,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."menus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_version_id" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."modifier_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"min_select" integer DEFAULT 0 NOT NULL,
	"max_select" integer DEFAULT 1 NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."modifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price_delta" numeric(14, 4) DEFAULT '0' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."product_modifier_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."product_price_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"old_price" numeric(14, 4),
	"new_price" numeric(14, 4) NOT NULL,
	"changed_by" uuid,
	"reason" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."product_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price" numeric(14, 4) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"sku" text,
	"base_price" numeric(14, 4) NOT NULL,
	"tax_rate_id" uuid,
	"image_asset_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."seating_areas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."table_qr_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"table_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"label" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "table_qr_codes_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."tax_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"restaurant_id" uuid,
	"name" text NOT NULL,
	"rate" numeric(9, 6) NOT NULL,
	"is_inclusive" boolean DEFAULT false NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_operating_hours" ADD CONSTRAINT "branch_operating_hours_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_operating_hours" ADD CONSTRAINT "branch_operating_hours_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_product_overrides" ADD CONSTRAINT "branch_product_overrides_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_product_overrides" ADD CONSTRAINT "branch_product_overrides_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_product_overrides" ADD CONSTRAINT "branch_product_overrides_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_settings" ADD CONSTRAINT "branch_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_settings" ADD CONSTRAINT "branch_settings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branch_settings" ADD CONSTRAINT "branch_settings_menu_id_menus_id_fk" FOREIGN KEY ("menu_id") REFERENCES "app"."menus"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."categories" ADD CONSTRAINT "categories_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."categories" ADD CONSTRAINT "categories_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "app"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."dining_tables" ADD CONSTRAINT "dining_tables_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."dining_tables" ADD CONSTRAINT "dining_tables_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."dining_tables" ADD CONSTRAINT "dining_tables_seating_area_id_seating_areas_id_fk" FOREIGN KEY ("seating_area_id") REFERENCES "app"."seating_areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_categories" ADD CONSTRAINT "menu_categories_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_categories" ADD CONSTRAINT "menu_categories_menu_id_menus_id_fk" FOREIGN KEY ("menu_id") REFERENCES "app"."menus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_categories" ADD CONSTRAINT "menu_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "app"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_items" ADD CONSTRAINT "menu_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_items" ADD CONSTRAINT "menu_items_menu_id_menus_id_fk" FOREIGN KEY ("menu_id") REFERENCES "app"."menus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_items" ADD CONSTRAINT "menu_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_versions" ADD CONSTRAINT "menu_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menu_versions" ADD CONSTRAINT "menu_versions_menu_id_menus_id_fk" FOREIGN KEY ("menu_id") REFERENCES "app"."menus"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menus" ADD CONSTRAINT "menus_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."menus" ADD CONSTRAINT "menus_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "app"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."modifier_groups" ADD CONSTRAINT "modifier_groups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."modifier_groups" ADD CONSTRAINT "modifier_groups_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "app"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."modifiers" ADD CONSTRAINT "modifiers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."modifiers" ADD CONSTRAINT "modifiers_group_id_modifier_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "app"."modifier_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_modifier_groups" ADD CONSTRAINT "product_modifier_groups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_modifier_groups" ADD CONSTRAINT "product_modifier_groups_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_modifier_groups" ADD CONSTRAINT "product_modifier_groups_group_id_modifier_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "app"."modifier_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_price_history" ADD CONSTRAINT "product_price_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_price_history" ADD CONSTRAINT "product_price_history_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_variants" ADD CONSTRAINT "product_variants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."product_variants" ADD CONSTRAINT "product_variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."products" ADD CONSTRAINT "products_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."products" ADD CONSTRAINT "products_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "app"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "app"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."products" ADD CONSTRAINT "products_tax_rate_id_tax_rates_id_fk" FOREIGN KEY ("tax_rate_id") REFERENCES "app"."tax_rates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."seating_areas" ADD CONSTRAINT "seating_areas_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."seating_areas" ADD CONSTRAINT "seating_areas_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."table_qr_codes" ADD CONSTRAINT "table_qr_codes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."table_qr_codes" ADD CONSTRAINT "table_qr_codes_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."table_qr_codes" ADD CONSTRAINT "table_qr_codes_table_id_dining_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "app"."dining_tables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tax_rates" ADD CONSTRAINT "tax_rates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tax_rates" ADD CONSTRAINT "tax_rates_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "app"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assets_org_idx" ON "app"."assets" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assets_org_checksum_key" ON "app"."assets" USING btree ("organization_id","checksum","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "branch_operating_hours_key" ON "app"."branch_operating_hours" USING btree ("branch_id","day_of_week");--> statement-breakpoint
CREATE INDEX "branch_operating_hours_branch_idx" ON "app"."branch_operating_hours" USING btree ("branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "branch_product_overrides_key" ON "app"."branch_product_overrides" USING btree ("branch_id","product_id");--> statement-breakpoint
CREATE INDEX "branch_product_overrides_product_idx" ON "app"."branch_product_overrides" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_restaurant_name_key" ON "app"."categories" USING btree ("restaurant_id",lower("name")) WHERE "app"."categories"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "categories_restaurant_idx" ON "app"."categories" USING btree ("restaurant_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "dining_tables_branch_code_key" ON "app"."dining_tables" USING btree ("branch_id","code") WHERE "app"."dining_tables"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "dining_tables_branch_idx" ON "app"."dining_tables" USING btree ("branch_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "menu_categories_key" ON "app"."menu_categories" USING btree ("menu_id","category_id");--> statement-breakpoint
CREATE INDEX "menu_categories_menu_idx" ON "app"."menu_categories" USING btree ("menu_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "menu_items_key" ON "app"."menu_items" USING btree ("menu_id","product_id");--> statement-breakpoint
CREATE INDEX "menu_items_menu_idx" ON "app"."menu_items" USING btree ("menu_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "menu_versions_key" ON "app"."menu_versions" USING btree ("menu_id","version");--> statement-breakpoint
CREATE INDEX "menu_versions_menu_idx" ON "app"."menu_versions" USING btree ("menu_id","published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "menus_restaurant_name_key" ON "app"."menus" USING btree ("restaurant_id",lower("name")) WHERE "app"."menus"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "menus_restaurant_idx" ON "app"."menus" USING btree ("restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "modifier_groups_restaurant_name_key" ON "app"."modifier_groups" USING btree ("restaurant_id",lower("name")) WHERE "app"."modifier_groups"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "modifier_groups_restaurant_idx" ON "app"."modifier_groups" USING btree ("restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "modifiers_group_name_key" ON "app"."modifiers" USING btree ("group_id",lower("name"));--> statement-breakpoint
CREATE INDEX "modifiers_group_idx" ON "app"."modifiers" USING btree ("group_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "product_modifier_groups_key" ON "app"."product_modifier_groups" USING btree ("product_id","group_id");--> statement-breakpoint
CREATE INDEX "product_modifier_groups_product_idx" ON "app"."product_modifier_groups" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "product_price_history_product_idx" ON "app"."product_price_history" USING btree ("product_id","changed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_name_key" ON "app"."product_variants" USING btree ("product_id",lower("name"));--> statement-breakpoint
CREATE INDEX "product_variants_product_idx" ON "app"."product_variants" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_restaurant_sku_key" ON "app"."products" USING btree ("restaurant_id","sku") WHERE "app"."products"."sku" is not null and "app"."products"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "products_restaurant_idx" ON "app"."products" USING btree ("restaurant_id","category_id","sort_order");--> statement-breakpoint
CREATE INDEX "products_org_idx" ON "app"."products" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seating_areas_branch_name_key" ON "app"."seating_areas" USING btree ("branch_id",lower("name")) WHERE "app"."seating_areas"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "seating_areas_branch_idx" ON "app"."seating_areas" USING btree ("branch_id","sort_order");--> statement-breakpoint
CREATE INDEX "table_qr_codes_table_idx" ON "app"."table_qr_codes" USING btree ("table_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "table_qr_codes_active_key" ON "app"."table_qr_codes" USING btree ("table_id") WHERE "app"."table_qr_codes"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "tax_rates_scope_name_key" ON "app"."tax_rates" USING btree ("organization_id",coalesce("restaurant_id", '00000000-0000-0000-0000-000000000000'::uuid),lower("name")) WHERE "app"."tax_rates"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "tax_rates_org_idx" ON "app"."tax_rates" USING btree ("organization_id");
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Deferred foreign keys
--
-- `assets` and `menu_versions` are created below the tables that point at them, and the generator
-- cannot order a cycle. Both are nullable, because a product exists before its photo does and a menu
-- exists before its first publish.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."products"
  ADD CONSTRAINT "products_image_asset_id_assets_id_fk"
  FOREIGN KEY ("image_asset_id") REFERENCES "app"."assets"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "app"."menus"
  ADD CONSTRAINT "menus_published_version_id_menu_versions_id_fk"
  FOREIGN KEY ("published_version_id") REFERENCES "app"."menu_versions"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX "products_asset_idx" ON "app"."products" ("image_asset_id");
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- updated_at triggers (function created in 0000). `menu_versions` and `product_price_history` are
-- append-only history and deliberately have no updated_at.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "categories_set_updated_at" BEFORE UPDATE ON "app"."categories" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "tax_rates_set_updated_at" BEFORE UPDATE ON "app"."tax_rates" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "products_set_updated_at" BEFORE UPDATE ON "app"."products" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "product_variants_set_updated_at" BEFORE UPDATE ON "app"."product_variants" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "modifier_groups_set_updated_at" BEFORE UPDATE ON "app"."modifier_groups" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "modifiers_set_updated_at" BEFORE UPDATE ON "app"."modifiers" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "product_modifier_groups_set_updated_at" BEFORE UPDATE ON "app"."product_modifier_groups" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "menus_set_updated_at" BEFORE UPDATE ON "app"."menus" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "menu_categories_set_updated_at" BEFORE UPDATE ON "app"."menu_categories" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "menu_items_set_updated_at" BEFORE UPDATE ON "app"."menu_items" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "branch_product_overrides_set_updated_at" BEFORE UPDATE ON "app"."branch_product_overrides" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "branch_settings_set_updated_at" BEFORE UPDATE ON "app"."branch_settings" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "branch_operating_hours_set_updated_at" BEFORE UPDATE ON "app"."branch_operating_hours" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "seating_areas_set_updated_at" BEFORE UPDATE ON "app"."seating_areas" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "dining_tables_set_updated_at" BEFORE UPDATE ON "app"."dining_tables" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "table_qr_codes_set_updated_at" BEFORE UPDATE ON "app"."table_qr_codes" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "assets_set_updated_at" BEFORE UPDATE ON "app"."assets" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Row-Level Security — same shape as 0001: every M2 table is tenant-owned, so the policy is the
-- organization check and nothing else. A query that forgets its scope returns zero rows.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."categories" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "categories_tenant_isolation" ON "app"."categories"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."tax_rates" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."tax_rates" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tax_rates_tenant_isolation" ON "app"."tax_rates"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."products" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."products" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "products_tenant_isolation" ON "app"."products"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."product_variants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."product_variants" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "product_variants_tenant_isolation" ON "app"."product_variants"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."modifier_groups" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."modifier_groups" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "modifier_groups_tenant_isolation" ON "app"."modifier_groups"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."modifiers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."modifiers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "modifiers_tenant_isolation" ON "app"."modifiers"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."product_modifier_groups" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."product_modifier_groups" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "product_modifier_groups_tenant_isolation" ON "app"."product_modifier_groups"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."menus" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."menus" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "menus_tenant_isolation" ON "app"."menus"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."menu_categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."menu_categories" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "menu_categories_tenant_isolation" ON "app"."menu_categories"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."menu_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."menu_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "menu_items_tenant_isolation" ON "app"."menu_items"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."menu_versions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."menu_versions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "menu_versions_tenant_isolation" ON "app"."menu_versions"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."branch_product_overrides" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."branch_product_overrides" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "branch_product_overrides_tenant_isolation" ON "app"."branch_product_overrides"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."product_price_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."product_price_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "product_price_history_tenant_isolation" ON "app"."product_price_history"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."branch_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."branch_settings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "branch_settings_tenant_isolation" ON "app"."branch_settings"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."branch_operating_hours" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."branch_operating_hours" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "branch_operating_hours_tenant_isolation" ON "app"."branch_operating_hours"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."seating_areas" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."seating_areas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "seating_areas_tenant_isolation" ON "app"."seating_areas"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."dining_tables" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."dining_tables" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "dining_tables_tenant_isolation" ON "app"."dining_tables"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."table_qr_codes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."table_qr_codes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "table_qr_codes_tenant_isolation" ON "app"."table_qr_codes"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."assets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."assets" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "assets_tenant_isolation" ON "app"."assets"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Application role grants for the new tables, and the append-only guard on history.
--
-- `menu_versions` and `product_price_history` answer "what did this cost, and what did the guest see,
-- on that date". Both are worthless if the application can rewrite them, so the role may insert and
-- read but never update or delete.
-- ---------------------------------------------------------------------------------------------
-- `ON ALL TABLES` also re-grants the append-only tables from 0001, so their revokes are repeated here:
-- a blanket grant that silently re-opens the audit trail would be exactly the kind of regression the
-- RLS test exists to catch.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO app_api;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."audit_logs" FROM app_api;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."outbox_events" FROM app_api;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."menu_versions" FROM app_api;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."product_price_history" FROM app_api;
--> statement-breakpoint
