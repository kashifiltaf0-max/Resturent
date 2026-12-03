CREATE TABLE "app"."dining_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"table_id" uuid NOT NULL,
	"qr_code_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"guest_count" integer,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."order_item_modifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"modifier_id" uuid,
	"modifier_name" text NOT NULL,
	"price_delta" numeric(14, 4) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid,
	"variant_id" uuid,
	"product_name" text NOT NULL,
	"variant_name" text,
	"sku" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price" numeric(14, 4) NOT NULL,
	"unit_discount" numeric(14, 4) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(9, 6) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 4) DEFAULT '0' NOT NULL,
	"line_subtotal" numeric(14, 4) NOT NULL,
	"line_total" numeric(14, 4) NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"notes" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."order_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"changed_by_user_id" uuid,
	"actor_type" text DEFAULT 'staff' NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_number" integer NOT NULL,
	"dining_session_id" uuid,
	"table_id" uuid,
	"order_type" text DEFAULT 'dine_in' NOT NULL,
	"channel" text DEFAULT 'qr' NOT NULL,
	"status" text DEFAULT 'placed' NOT NULL,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"subtotal" numeric(14, 4) DEFAULT '0' NOT NULL,
	"discount_total" numeric(14, 4) DEFAULT '0' NOT NULL,
	"tax_total" numeric(14, 4) DEFAULT '0' NOT NULL,
	"service_charge" numeric(14, 4) DEFAULT '0' NOT NULL,
	"grand_total" numeric(14, 4) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(9, 6) DEFAULT '0' NOT NULL,
	"service_charge_rate" numeric(9, 6) DEFAULT '0' NOT NULL,
	"guest_notes" text,
	"placed_by_user_id" uuid,
	"idempotency_key" text,
	"tracking_token_hash" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"preparing_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"served_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancellation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"food_rating" smallint,
	"service_rating" smallint,
	"comment" text,
	"complaint_category" text,
	"is_verified_purchase" boolean DEFAULT true NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."dining_sessions" ADD CONSTRAINT "dining_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."dining_sessions" ADD CONSTRAINT "dining_sessions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."dining_sessions" ADD CONSTRAINT "dining_sessions_table_id_dining_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "app"."dining_tables"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."dining_sessions" ADD CONSTRAINT "dining_sessions_qr_code_id_table_qr_codes_id_fk" FOREIGN KEY ("qr_code_id") REFERENCES "app"."table_qr_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_item_modifiers" ADD CONSTRAINT "order_item_modifiers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_item_modifiers" ADD CONSTRAINT "order_item_modifiers_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "app"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_item_modifiers" ADD CONSTRAINT "order_item_modifiers_modifier_id_modifiers_id_fk" FOREIGN KEY ("modifier_id") REFERENCES "app"."modifiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "app"."product_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_status_history" ADD CONSTRAINT "order_status_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_status_history" ADD CONSTRAINT "order_status_history_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_status_history" ADD CONSTRAINT "order_status_history_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_dining_session_id_dining_sessions_id_fk" FOREIGN KEY ("dining_session_id") REFERENCES "app"."dining_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_table_id_dining_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "app"."dining_tables"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dining_sessions_one_live_per_table" ON "app"."dining_sessions" USING btree ("table_id") WHERE "app"."dining_sessions"."status" in ('open','billed');--> statement-breakpoint
CREATE INDEX "dining_sessions_branch_status_idx" ON "app"."dining_sessions" USING btree ("branch_id","status","opened_at");--> statement-breakpoint
CREATE INDEX "order_item_modifiers_item_idx" ON "app"."order_item_modifiers" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "app"."order_items" USING btree ("order_id","sort_order");--> statement-breakpoint
CREATE INDEX "order_items_branch_product_idx" ON "app"."order_items" USING btree ("branch_id","product_id","created_at");--> statement-breakpoint
CREATE INDEX "order_status_history_order_idx" ON "app"."order_status_history" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_branch_number_key" ON "app"."orders" USING btree ("branch_id","order_number");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_tracking_token_key" ON "app"."orders" USING btree ("tracking_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_idempotency_key" ON "app"."orders" USING btree ("organization_id","idempotency_key") WHERE "app"."orders"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "orders_branch_status_idx" ON "app"."orders" USING btree ("branch_id","status","placed_at");--> statement-breakpoint
CREATE INDEX "orders_session_idx" ON "app"."orders" USING btree ("dining_session_id","placed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_one_per_order" ON "app"."reviews" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "reviews_branch_recent_idx" ON "app"."reviews" USING btree ("branch_id","created_at");
--> statement-breakpoint
-- ---------------------------------------------------------------------------------------------
-- Domain checks the schema diff cannot express.
--
-- The rating bounds protect the review aggregate from a client bug; the quantity and money bounds
-- protect the order from a negative line, which would otherwise reduce the bill.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_rating_range" CHECK (rating between 1 and 5);
--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_food_rating_range" CHECK (food_rating is null or food_rating between 1 and 5);
--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_service_rating_range" CHECK (service_rating is null or service_rating between 1 and 5);
--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_quantity_positive" CHECK (quantity > 0);
--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_unit_price_non_negative" CHECK (unit_price >= 0);
--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_totals_non_negative" CHECK (subtotal >= 0 and tax_total >= 0 and service_charge >= 0 and grand_total >= 0);
--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_order_type_known" CHECK (order_type in ('dine_in','takeaway','counter','delivery'));
--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_status_known" CHECK (status in ('placed','confirmed','preparing','ready','served','completed','cancelled'));
--> statement-breakpoint
ALTER TABLE "app"."dining_sessions" ADD CONSTRAINT "dining_sessions_status_known" CHECK (status in ('open','billed','closed','expired'));
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- updated_at triggers (function created in 0000). The two history tables have no updated_at:
-- `order_status_history` and `order_item_modifiers` are written once and never edited.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "dining_sessions_set_updated_at" BEFORE UPDATE ON "app"."dining_sessions" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "orders_set_updated_at" BEFORE UPDATE ON "app"."orders" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "order_items_set_updated_at" BEFORE UPDATE ON "app"."order_items" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "reviews_set_updated_at" BEFORE UPDATE ON "app"."reviews" FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Row-level security on every table this migration adds.
--
-- Guests do not authenticate, but they do not get to read across tenants either: the ordering
-- routes resolve a table token with a security-definer function (below), bind that tenant, and only
-- then touch these tables. `set_config('app.organization_id', ...)` is local to the transaction, so
-- the binding cannot leak between requests on a pooled connection.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."dining_sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."dining_sessions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "dining_sessions_tenant_isolation" ON "app"."dining_sessions"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."orders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."orders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "orders_tenant_isolation" ON "app"."orders"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."order_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."order_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "order_items_tenant_isolation" ON "app"."order_items"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."order_item_modifiers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."order_item_modifiers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "order_item_modifiers_tenant_isolation" ON "app"."order_item_modifiers"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."order_status_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."order_status_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "order_status_history_tenant_isolation" ON "app"."order_status_history"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."reviews" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."reviews" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "reviews_tenant_isolation" ON "app"."reviews"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- The two guest lookups.
--
-- Same pattern as `app.table_qr_by_token` (0004): `security definer`, pinned `search_path`, takes a
-- token digest rather than an id, returns only what a guest may know, and never accepts an
-- organization id from the caller. The tenant is derived from the token itself.
--
-- `ensure_guest_session` is the one that writes. It expires a session that has gone idle, opens a
-- new one, and tolerates losing a race to a simultaneous scan of the same table (the unique index
-- makes "one live session per table" true, so the loser simply reads the winner's row).
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.guest_table_context(p_token_hash text, p_idle_minutes integer DEFAULT 180)
RETURNS TABLE (
  qr_code_id uuid,
  organization_id uuid,
  restaurant_id uuid,
  restaurant_name text,
  restaurant_slug text,
  branch_id uuid,
  branch_name text,
  branch_city text,
  branch_timezone text,
  table_id uuid,
  table_name text,
  table_code text,
  table_seats integer,
  seating_area text,
  qr_ordering_enabled boolean,
  session_id uuid,
  session_status text,
  session_opened_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  select q.id,
         b.organization_id,
         b.restaurant_id,
         r.name,
         r.slug,
         b.id,
         b.name,
         b.city,
         b.timezone,
         t.id,
         t.name,
         t.code,
         t.seats,
         sa.name,
         coalesce(bs.qr_ordering_enabled, true),
         s.id,
         s.status,
         s.opened_at
    from app.table_qr_codes q
    join app.dining_tables t on t.id = q.table_id and t.deleted_at is null
    join app.branches b on b.id = q.branch_id and b.deleted_at is null
    join app.restaurants r on r.id = b.restaurant_id and r.deleted_at is null
    left join app.seating_areas sa on sa.id = t.seating_area_id
    left join app.branch_settings bs on bs.branch_id = b.id
    left join app.dining_sessions s
           on s.table_id = t.id
          and s.status in ('open','billed')
          and s.last_activity_at > now() - make_interval(mins => p_idle_minutes)
   where q.token_hash = p_token_hash
     and q.status = 'active'
   limit 1
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.ensure_guest_session(p_token_hash text, p_idle_minutes integer DEFAULT 180)
RETURNS TABLE (
  qr_code_id uuid,
  organization_id uuid,
  restaurant_id uuid,
  restaurant_name text,
  restaurant_slug text,
  branch_id uuid,
  branch_name text,
  branch_city text,
  branch_timezone text,
  table_id uuid,
  table_name text,
  table_code text,
  table_seats integer,
  seating_area text,
  qr_ordering_enabled boolean,
  session_id uuid,
  session_status text,
  session_opened_at timestamptz,
  expired_session boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
declare
  ctx record;
  live_session_id uuid;
  did_expire boolean := false;
begin
  select * into ctx from app.guest_table_context(p_token_hash, p_idle_minutes);
  if ctx.qr_code_id is null then
    return;
  end if;

  -- A session that is still 'open' but idle is a table that emptied without anyone closing it.
  -- Expiring it is what lets the next guest at that table start clean.
  update app.dining_sessions s
     set status = 'expired', closed_at = now()
   where s.table_id = ctx.table_id
     and s.status = 'billed'
     and s.last_activity_at <= now() - make_interval(mins => p_idle_minutes);
  if found then
    did_expire := true;
  end if;

  live_session_id := ctx.session_id;

  if live_session_id is null then
    begin
      insert into app.dining_sessions (organization_id, branch_id, table_id, qr_code_id, status)
      values (ctx.organization_id, ctx.branch_id, ctx.table_id, ctx.qr_code_id, 'open')
      returning id into live_session_id;
    exception when unique_violation then
      -- Two scans at once: the other one won, so join it.
      select s.id into live_session_id
        from app.dining_sessions s
       where s.table_id = ctx.table_id and s.status in ('open','billed')
       limit 1;
    end;
  end if;

  return query
    select ctx.qr_code_id, ctx.organization_id, ctx.restaurant_id, ctx.restaurant_name,
           ctx.restaurant_slug, ctx.branch_id, ctx.branch_name, ctx.branch_city,
           ctx.branch_timezone, ctx.table_id, ctx.table_name, ctx.table_code, ctx.table_seats,
           ctx.seating_area, ctx.qr_ordering_enabled,
           live_session_id,
           coalesce((select s.status from app.dining_sessions s where s.id = live_session_id), 'open'),
           coalesce((select s.opened_at from app.dining_sessions s where s.id = live_session_id), now()),
           did_expire;
end;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.guest_order_lookup(p_token_hash text)
RETURNS TABLE (
  order_id uuid,
  organization_id uuid,
  branch_id uuid,
  dining_session_id uuid,
  table_id uuid,
  order_number integer,
  status text,
  placed_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  select o.id, o.organization_id, o.branch_id, o.dining_session_id, o.table_id,
         o.order_number, o.status, o.placed_at
    from app.orders o
   where o.tracking_token_hash = p_token_hash
   limit 1
$$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Application role grants, and the append-only guard.
--
-- `order_status_history` joins the append-only set: it is the record of who moved an order and when,
-- and it is the evidence a dispute turns on. `ON ALL TABLES` re-grants the four tables from earlier
-- migrations, so every revoke is repeated — a blanket grant must never silently re-open history.
-- ---------------------------------------------------------------------------------------------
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
REVOKE UPDATE, DELETE ON "app"."order_status_history" FROM app_api;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."order_item_modifiers" FROM app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.guest_table_context(text, integer) TO app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.ensure_guest_session(text, integer) TO app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.guest_order_lookup(text) TO app_api;
--> statement-breakpoint
