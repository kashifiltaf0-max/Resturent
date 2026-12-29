CREATE TABLE "app"."bill_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"order_id" uuid,
	"order_item_id" uuid,
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_price" numeric(14, 4) NOT NULL,
	"line_subtotal" numeric(14, 4) NOT NULL,
	"tax_amount" numeric(14, 4) DEFAULT '0' NOT NULL,
	"line_total" numeric(14, 4) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"dining_session_id" uuid,
	"number" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"subtotal" numeric(14, 4) DEFAULT '0' NOT NULL,
	"discount_total" numeric(14, 4) DEFAULT '0' NOT NULL,
	"tax_total" numeric(14, 4) DEFAULT '0' NOT NULL,
	"service_charge" numeric(14, 4) DEFAULT '0' NOT NULL,
	"grand_total" numeric(14, 4) DEFAULT '0' NOT NULL,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"opened_by_user_id" uuid,
	"settled_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."payment_methods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"provider" text,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"amount" numeric(14, 4) NOT NULL,
	"currency" text NOT NULL,
	"provider" text,
	"provider_event_id" text,
	"provider_payload" jsonb,
	"source" text DEFAULT 'api' NOT NULL,
	"note" text,
	"created_by_user_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."payment_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"signature_valid" boolean NOT NULL,
	"processed_at" timestamp with time zone,
	"processing_error" text,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"order_id" uuid,
	"method_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"amount" numeric(14, 4) NOT NULL,
	"tip_amount" numeric(14, 4) DEFAULT '0' NOT NULL,
	"refunded_amount" numeric(14, 4) DEFAULT '0' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"provider" text,
	"provider_reference" text,
	"card_brand" text,
	"card_last4" text,
	"idempotency_key" text,
	"failure_code" text,
	"failure_reason" text,
	"created_by_user_id" uuid,
	"captured_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."pos_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opening_float" numeric(14, 4) DEFAULT '0' NOT NULL,
	"expected_cash" numeric(14, 4),
	"counted_cash" numeric(14, 4),
	"variance" numeric(14, 4),
	"currency" text DEFAULT 'USD' NOT NULL,
	"opened_by_user_id" uuid,
	"closed_by_user_id" uuid,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "app"."receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"number" text NOT NULL,
	"currency" text NOT NULL,
	"total" numeric(14, 4) NOT NULL,
	"snapshot" jsonb NOT NULL,
	"issued_by_user_id" uuid,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."bill_items" ADD CONSTRAINT "bill_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."bill_items" ADD CONSTRAINT "bill_items_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "app"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."bill_items" ADD CONSTRAINT "bill_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."bills" ADD CONSTRAINT "bills_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."bills" ADD CONSTRAINT "bills_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."bills" ADD CONSTRAINT "bills_dining_session_id_dining_sessions_id_fk" FOREIGN KEY ("dining_session_id") REFERENCES "app"."dining_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment_methods" ADD CONSTRAINT "payment_methods_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment_methods" ADD CONSTRAINT "payment_methods_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" ADD CONSTRAINT "payment_transactions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" ADD CONSTRAINT "payment_transactions_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "app"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "app"."bills"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "app"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_method_id_payment_methods_id_fk" FOREIGN KEY ("method_id") REFERENCES "app"."payment_methods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."pos_shifts" ADD CONSTRAINT "pos_shifts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."pos_shifts" ADD CONSTRAINT "pos_shifts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."receipts" ADD CONSTRAINT "receipts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."receipts" ADD CONSTRAINT "receipts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "app"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."receipts" ADD CONSTRAINT "receipts_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "app"."bills"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."receipts" ADD CONSTRAINT "receipts_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "app"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_items_bill_idx" ON "app"."bill_items" USING btree ("bill_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "bills_branch_number_key" ON "app"."bills" USING btree ("branch_id","number");--> statement-breakpoint
CREATE INDEX "bills_branch_status_idx" ON "app"."bills" USING btree ("branch_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "bills_session_key" ON "app"."bills" USING btree ("dining_session_id") WHERE "app"."bills"."status" <> 'void' and "app"."bills"."dining_session_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_methods_key" ON "app"."payment_methods" USING btree ("branch_id","code");--> statement-breakpoint
CREATE INDEX "payment_transactions_payment_idx" ON "app"."payment_transactions" USING btree ("payment_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_transactions_provider_event_key" ON "app"."payment_transactions" USING btree ("provider_event_id") WHERE "app"."payment_transactions"."provider_event_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_webhook_events_key" ON "app"."payment_webhook_events" USING btree ("provider","provider_event_id");--> statement-breakpoint
CREATE INDEX "payments_bill_idx" ON "app"."payments" USING btree ("bill_id","created_at");--> statement-breakpoint
CREATE INDEX "payments_branch_day_idx" ON "app"."payments" USING btree ("branch_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_idempotency_key" ON "app"."payments" USING btree ("organization_id","idempotency_key") WHERE "app"."payments"."idempotency_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_reference_key" ON "app"."payments" USING btree ("provider","provider_reference") WHERE "app"."payments"."provider_reference" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "pos_shifts_one_open_per_branch" ON "app"."pos_shifts" USING btree ("branch_id") WHERE "app"."pos_shifts"."status" = 'open';--> statement-breakpoint
CREATE INDEX "pos_shifts_branch_idx" ON "app"."pos_shifts" USING btree ("branch_id","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_branch_number_key" ON "app"."receipts" USING btree ("branch_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_payment_key" ON "app"."receipts" USING btree ("payment_id");--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Domain constraints.
--
-- The status vocabularies live in the database as well as in the contracts: a value that reaches
-- `payments.status` from a webhook, a retry or a future integration is still a value the ledger must
-- be able to read. The money checks are here because "a refund cannot exceed its payment" is a fact,
-- not a service-layer courtesy.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."payment_methods" ADD CONSTRAINT "payment_methods_code_check"
  CHECK ("code" in ('cash','card_terminal','card_online','wallet','bank_transfer','counter'));--> statement-breakpoint
ALTER TABLE "app"."bills" ADD CONSTRAINT "bills_status_check"
  CHECK ("status" in ('open','partially_paid','paid','void'));--> statement-breakpoint
ALTER TABLE "app"."bills" ADD CONSTRAINT "bills_money_check"
  CHECK ("subtotal" >= 0 and "discount_total" >= 0 and "tax_total" >= 0
         and "service_charge" >= 0 and "grand_total" >= 0);--> statement-breakpoint
ALTER TABLE "app"."bill_items" ADD CONSTRAINT "bill_items_quantity_check" CHECK ("quantity" > 0);--> statement-breakpoint
ALTER TABLE "app"."bill_items" ADD CONSTRAINT "bill_items_money_check"
  CHECK ("unit_price" >= 0 and "line_subtotal" >= 0 and "tax_amount" >= 0 and "line_total" >= 0);--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_status_check"
  CHECK ("status" in ('pending','authorised','captured','partially_refunded','refunded','failed','cancelled'));--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_amount_check" CHECK ("amount" > 0);--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_refunded_check"
  CHECK ("refunded_amount" >= 0 and "refunded_amount" <= "amount");--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" ADD CONSTRAINT "payment_transactions_type_check"
  CHECK ("type" in ('authorise','capture','refund','void','chargeback','fee'));--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" ADD CONSTRAINT "payment_transactions_status_check"
  CHECK ("status" in ('pending','succeeded','failed'));--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" ADD CONSTRAINT "payment_transactions_amount_check" CHECK ("amount" > 0);--> statement-breakpoint
ALTER TABLE "app"."payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_event_check"
  CHECK (length("provider_event_id") > 0 and length("provider") > 0);--> statement-breakpoint
ALTER TABLE "app"."receipts" ADD CONSTRAINT "receipts_total_check" CHECK ("total" >= 0);--> statement-breakpoint
ALTER TABLE "app"."pos_shifts" ADD CONSTRAINT "pos_shifts_status_check" CHECK ("status" in ('open','closed'));--> statement-breakpoint
ALTER TABLE "app"."pos_shifts" ADD CONSTRAINT "pos_shifts_cash_check"
  CHECK ("opening_float" >= 0 and ("counted_cash" is null or "counted_cash" >= 0));--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- updated_at maintenance. `payment_transactions`, `payment_webhook_events`, `bill_items` and
-- `receipts` have no `updated_at` on purpose: they are never updated.
-- ---------------------------------------------------------------------------------------------
CREATE TRIGGER "payment_methods_set_updated_at" BEFORE UPDATE ON "app"."payment_methods"
FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "bills_set_updated_at" BEFORE UPDATE ON "app"."bills"
FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
CREATE TRIGGER "payments_set_updated_at" BEFORE UPDATE ON "app"."payments"
FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
-- `pos_shifts` has no `updated_at`: closing stamps `closed_at`, and a shift is never edited otherwise.

-- ---------------------------------------------------------------------------------------------
-- Row-Level Security. Every one of these tables is tenant-owned, including the webhook log: a
-- callback that cannot be attributed to an organization is still not another tenant's business.
-- ---------------------------------------------------------------------------------------------
ALTER TABLE "app"."payment_methods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."payment_methods" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_methods_tenant_isolation" ON "app"."payment_methods"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."bills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."bills" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bills_tenant_isolation" ON "app"."bills"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."bill_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."bill_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bill_items_tenant_isolation" ON "app"."bill_items"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."payments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payments_tenant_isolation" ON "app"."payments"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."payment_transactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_transactions_tenant_isolation" ON "app"."payment_transactions"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."payment_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."payment_webhook_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_webhook_events_tenant_isolation" ON "app"."payment_webhook_events"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."receipts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "receipts_tenant_isolation" ON "app"."receipts"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint
ALTER TABLE "app"."pos_shifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."pos_shifts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "pos_shifts_tenant_isolation" ON "app"."pos_shifts"
  USING ("organization_id" = app.current_organization_id())
  WITH CHECK ("organization_id" = app.current_organization_id());--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Application role grants and the append-only guard.
--
-- Three tables join the append-only set, which now stands at eleven: the provider ledger, the bill's
-- lines and the receipt. Each of them is evidence of what a guest was charged and paid, and evidence
-- that can be rewritten is not evidence. `ON ALL TABLES` re-grants every earlier table, so every
-- revoke is repeated here.
-- ---------------------------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."audit_logs" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."outbox_events" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."menu_versions" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."product_price_history" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."order_status_history" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."order_item_modifiers" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."kitchen_ticket_items" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."order_edits" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."payment_transactions" FROM app_api;--> statement-breakpoint
-- The webhook log is the one payments table that is *not* append-only. It records delivery and
-- processing state for callbacks (`processed_at`, `processing_error`), while the evidence of what
-- happened to the money lives in `payment_transactions`, which stays append-only. Deleting an event is
-- still forbidden.
REVOKE DELETE ON "app"."payment_webhook_events" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."bill_items" FROM app_api;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "app"."receipts" FROM app_api;--> statement-breakpoint

