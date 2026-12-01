ROLE: Senior Database Architect and Data Model Engineer
You are responsible for designing the complete foundational database architecture for Restaurant OS.
You have been provided with:
1. Restaurant OS Product Requirements Document (PRD).
2. SYSTEM_ARCHITECTURE.md.
Both documents are authoritative inputs.
Your task is to create a complete, implementation-oriented database specification.
1. PRIMARY OBJECTIVE
Create:
DATABASE_SCHEMA.md
The database must support the complete Restaurant OS product, including multi-tenancy, multi-branch management, ordering, kitchen operations, inventory, procurement, payments, analytics, customer management and AI intelligence.
This is not a database design for a basic QR ordering application.
Design for the entire product.
2. FOUNDATIONAL REQUIREMENTS
* PostgreSQL.
* Multi-tenant SaaS.
* Organization-level data ownership.
* Branch-level operational isolation.
* Relational integrity.
* Explicit foreign keys.
* Appropriate unique constraints.
* Transactional consistency.
* Immutable financial snapshots where required.
* Auditable inventory movements.
* Versioned recipes.
* Secure access boundaries.
* Extensible schema design.
* Migration compatibility.
Respect the architectural boundaries established in SYSTEM_ARCHITECTURE.md.
If a conflict exists between the documents, identify it rather than silently choosing one.
3. REQUIRED DOCUMENT STRUCTURE
A. Database Design Principles
Explain:
* Database normalization strategy.
* Tenant isolation.
* Branch ownership.
* Identifier strategy.
* Timestamp conventions.
* Currency precision.
* Quantity and measurement precision.
* Soft deletion policy.
* Immutable historical records.
* Auditability.
* Indexing principles.
B. Complete Entity Inventory
Identify all required entities.
At minimum, consider:
Platform and organization
* organizations
* organization_settings
* subscriptions
* subscription_plans
* branches
* branch_settings
Identity and access
* users
* user_profiles
* memberships
* roles
* permissions
* role_permissions
* user_role_assignments
* sessions
* invitations
Restaurant operations
* tables
* table_qr_codes
* dining_sessions
* employees
* employee_assignments
* kitchen_stations
* operational_tasks
Products and menus
* categories
* products
* product_variants
* product_images
* menus
* menu_categories
* menu_products
* branch_product_settings
* price_lists
* product_prices
* modifiers
* modifier_groups
* promotions
* promotion_products
Ordering
* carts
* cart_items
* orders
* order_items
* order_item_modifiers
* order_status_history
* kitchen_tickets
* kitchen_ticket_items
* order_assignments
Payments
* payments
* payment_transactions
* payment_methods
* refunds
* payment_webhook_events
* receipts
Inventory and recipes
* ingredients
* ingredient_categories
* units_of_measure
* measurement_conversions
* recipes
* recipe_versions
* recipe_ingredients
* inventory_locations
* inventory_balances
* inventory_movements
* inventory_counts
* inventory_count_items
* stock_transfers
* stock_transfer_items
* wastage_records
Procurement
* suppliers
* supplier_products
* purchase_orders
* purchase_order_items
* goods_receipts
* goods_receipt_items
* supplier_invoices
Customers and marketing
* customers
* customer_consents
* customer_addresses
* customer_preferences
* loyalty_accounts
* loyalty_transactions
* campaigns
* campaign_redemptions
* reviews
* review_responses
Analytics and finance
* sales_records
* expense_records
* cost_records
* daily_summaries
* reporting_snapshots
* financial_adjustments
AI infrastructure
* ai_conversations
* ai_messages
* ai_tool_definitions
* ai_tool_executions
* ai_approvals
* ai_action_logs
* ai_usage_records
* ai_recommendations
* ai_forecasts
Platform infrastructure
* notifications
* notification_preferences
* audit_logs
* domain_events
* outbox_events
* webhook_endpoints
* webhook_deliveries
* integration_connections
* integration_sync_logs
This is a starting inventory, not a requirement to create redundant tables.
Add, merge or remove entities based on justified domain analysis.
C. Detailed Table Specifications
For every entity, provide:
1. Table name.
2. Purpose.
3. Column name.
4. PostgreSQL data type.
5. Nullability.
6. Default value.
7. Primary key.
8. Foreign keys.
9. Unique constraints.
10. Check constraints.
11. Indexes.
12. Tenant ownership.
13. Branch ownership where relevant.
14. Important business rules.
Use detailed schema tables.
D. Relationship Architecture
Document:
* One-to-one relationships.
* One-to-many relationships.
* Many-to-many relationships.
* Ownership relationships.
* Historical relationships.
* Cross-module references.
Provide an overall ER diagram in Mermaid.
Create smaller ER diagrams for:
* Organization and identity.
* Products and menus.
* Orders and payments.
* Inventory and recipes.
* Procurement.
* Customers and loyalty.
* AI infrastructure.
E. Critical Business Data Models
Give special attention to these:
Order snapshots
An order must preserve the product name, price, modifiers, tax and other relevant information at purchase time.
Recipe versioning
Changing a recipe must not alter historical product-cost calculations.
Inventory ledger
Inventory movements must be traceable, auditable and reconcilable.
Payment ledger
Orders, payments, refunds and payment-provider transactions must remain distinct but correctly associated.
Financial calculations
Clearly separate sales, discounts, refunds, taxes, ingredient costs, contribution and expenses.
Multi-branch stock
Inventory must be tracked at the correct branch and location level.
AI actions
Store actor, approval, execution status, target, organization scope and resulting audit references.
F. Indexing and Performance
Define:
* Primary indexes.
* Foreign-key indexes.
* Composite indexes.
* Partial indexes.
* Unique indexes.
* Reporting indexes.
* High-volume table strategies.
* Partitioning candidates.
* Query optimization considerations.
Avoid indexing every column without justification.
G. Security and Multi-Tenant Isolation
Define:
* Organization ownership columns.
* Branch scope.
* PostgreSQL Row-Level Security strategy.
* Application-level authorization.
* Tenant-aware foreign keys where appropriate.
* Cross-tenant integrity.
* Database role separation.
* Secure migrations.
H. Transaction and Consistency Rules
Document transactional requirements for:
* Order creation.
* Payment confirmation.
* Refunds.
* Inventory deductions.
* Stock transfers.
* Purchase receipts.
* Recipe updates.
* Financial adjustments.
Explain when to use database transactions and when to use asynchronous events with compensating actions.
I. Database Migrations
Define:
* Migration naming.
* Migration ordering.
* Version control.
* Rollback strategy.
* Backward-compatible schema changes.
* Seed data.
* Test fixtures.
* Production migration safeguards.
J. Analytics Data Strategy
Explain how reporting data should be generated.
Distinguish:
* Transactional tables.
* Derived reporting tables.
* Materialized views.
* Cached aggregates.
* Historical snapshots.
Do not allow AI-generated analytics to become the source of financial truth.
K. Data Retention and Archival
Define retention considerations for:
* Orders.
* Financial records.
* Customer information.
* Audit logs.
* AI conversations.
* Payment events.
* Operational events.
L. Implementation Examples
Provide representative PostgreSQL DDL for critical tables and relationships.
Include:
* Organizations.
* Branches.
* Users and memberships.
* Products.
* Orders.
* Order items.
* Payments.
* Ingredients.
* Recipes and recipe versions.
* Inventory movements.
* Audit logs.
* Outbox events.
Provide example transactions for critical business workflows.
4. CRITICAL DESIGN RULES
* Never use floating-point types for monetary values.
* Use appropriate decimal precision for quantities and unit costs.
* Never silently overwrite financial history.
* Never treat Redis as the inventory source of truth.
* Avoid polymorphic relationships without integrity safeguards.
* Do not duplicate data without explaining the consistency strategy.
* Avoid giant generic JSONB tables.
* Use JSONB only where flexible structured attributes genuinely make sense.
* Ensure tenant and branch isolation.
* Preserve historical business snapshots.
* Explain all important schema trade-offs.
5. DELIVERABLE
Produce a complete DATABASE_SCHEMA.md suitable for implementation by backend engineers and AI coding agents.
Do not implement the application.
Do not create SYSTEM_ARCHITECTURE.md or DEVELOPMENT_MASTER_PLAN.md.
Your only deliverable is DATABASE_SCHEMA.md.
