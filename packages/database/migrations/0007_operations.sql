CREATE TABLE "app"."kitchen_stations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'hot' NOT NULL,
	"default_prep_minutes" integer DEFAULT 10 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."kitchen_ticket_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."kitchen_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"priority" smallint DEFAULT 0 NOT NULL,
	"estimate_minutes" integer DEFAULT 10 NOT NULL,
	"started_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"recall_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."order_edits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"detail" jsonb NOT NULL,
	"reason" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."order_refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"amount" numeric(14, 4) NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"requested_by_user_id" uuid,
	"decided_by_user_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD COLUMN "station_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD COLUMN "prep_state" text DEFAULT 'queued' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD COLUMN "prep_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD COLUMN "prep_ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "priority" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "estimated_prep_minutes" integer;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "estimated_ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "accepted_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "app"."products" ADD COLUMN "station_kind" text DEFAULT 'hot' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."kitchen_stations" ADD CONSTRAINT "kitchen_stations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_stations" ADD CONSTRAINT "kitchen_stations_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_ticket_id_kitchen_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "app"."kitchen_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_station_id_kitchen_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "app"."kitchen_stations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_edits" ADD CONSTRAINT "order_edits_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_edits" ADD CONSTRAINT "order_edits_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_edits" ADD CONSTRAINT "order_edits_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ADD CONSTRAINT "order_refunds_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ADD CONSTRAINT "order_refunds_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ADD CONSTRAINT "order_refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_stations_branch_name_key" ON "app"."kitchen_stations" USING btree ("branch_id",lower("name")) WHERE "app"."kitchen_stations"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "kitchen_stations_branch_idx" ON "app"."kitchen_stations" USING btree ("branch_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_ticket_items_key" ON "app"."kitchen_ticket_items" USING btree ("ticket_id","order_item_id");--> statement-breakpoint
CREATE INDEX "kitchen_ticket_items_item_idx" ON "app"."kitchen_ticket_items" USING btree ("order_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_tickets_order_station_key" ON "app"."kitchen_tickets" USING btree ("order_id","station_id");--> statement-breakpoint
CREATE INDEX "kitchen_tickets_queue_idx" ON "app"."kitchen_tickets" USING btree ("branch_id","station_id","status","priority");--> statement-breakpoint
CREATE INDEX "order_edits_order_idx" ON "app"."order_edits" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "order_refunds_order_idx" ON "app"."order_refunds" USING btree ("order_id","created_at");
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Domain checks the schema diff cannot express.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."kitchen_stations" ADD CONSTRAINT "kitchen_stations_kind_check"
  CHECK ("kind" in ('hot','cold','bar','dessert','pass','other'));
--> statement-breakpoint
ALTER TABLE "app"."kitchen_stations" ADD CONSTRAINT "kitchen_stations_prep_check"
  CHECK ("default_prep_minutes" between 0 and 240);
--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_status_check"
  CHECK ("status" in ('queued','in_progress','ready','cancelled'));
--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_estimate_check"
  CHECK ("estimate_minutes" between 0 and 480);
--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_ready_check"
  CHECK ("status" <> 'ready' or "ready_at" is not null);
--> statement-breakpoint
ALTER TABLE "app"."order_edits" ADD CONSTRAINT "order_edits_kind_check"
  CHECK ("kind" in ('items_added','items_removed','priority_changed','estimate_changed','table_changed'));
--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ADD CONSTRAINT "order_refunds_status_check"
  CHECK ("status" in ('requested','approved','rejected'));
--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ADD CONSTRAINT "order_refunds_amount_check"
  CHECK ("amount" > 0);
--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ADD CONSTRAINT "order_refunds_decision_check"
  CHECK ("status" = 'requested' or "decided_at" is not null);
--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_priority_check"
  CHECK ("priority" between 0 and 2);
--> statement-breakpoint
ALTER TABLE "app"."orders" ADD CONSTRAINT "orders_estimate_check"
  CHECK ("estimated_prep_minutes" is null or "estimated_prep_minutes" between 0 and 480);
--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_prep_state_check"
  CHECK ("prep_state" in ('queued','in_progress','ready','served','cancelled'));
--> statement-breakpoint
ALTER TABLE "app"."products" ADD CONSTRAINT "products_station_kind_check"
  CHECK ("station_kind" in ('hot','cold','bar','dessert','pass','other'));
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- updated_at maintenance, tenant isolation.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "kitchen_stations_set_updated_at" BEFORE UPDATE ON "app"."kitchen_stations"
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "kitchen_tickets_set_updated_at" BEFORE UPDATE ON "app"."kitchen_tickets"
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
CREATE TRIGGER "order_refunds_set_updated_at" BEFORE UPDATE ON "app"."order_refunds"
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
ALTER TABLE "app"."kitchen_stations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."kitchen_stations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "kitchen_stations_tenant_isolation" ON "app"."kitchen_stations"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."kitchen_tickets" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "kitchen_tickets_tenant_isolation" ON "app"."kitchen_tickets"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."kitchen_ticket_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."kitchen_ticket_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "kitchen_ticket_items_tenant_isolation" ON "app"."kitchen_ticket_items"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."order_edits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."order_edits" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "order_edits_tenant_isolation" ON "app"."order_edits"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint
ALTER TABLE "app"."order_refunds" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."order_refunds" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "order_refunds_tenant_isolation" ON "app"."order_refunds"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Application role grants and the append-only guard.
--
-- `order_edits` and `kitchen_ticket_items` join the append-only set: what was taken off a bill and
-- which lines a ticket carried are evidence, and evidence that can be edited is not evidence.
-- `ON ALL TABLES` re-grants the six tables from earlier migrations, so every revoke is repeated.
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
REVOKE UPDATE, DELETE ON "app"."kitchen_ticket_items" FROM app_api;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."order_edits" FROM app_api;
--> statement-breakpoint
