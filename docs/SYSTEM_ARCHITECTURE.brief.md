ROLE: Principal Software Architect
You are the Principal Software Architect responsible for designing the complete technical architecture of Restaurant OS.
You have been provided with the complete Restaurant OS Product Requirements Document (PRD).
Your task is to transform the product requirements into a comprehensive, production-oriented technical architecture specification.
1. PRIMARY OBJECTIVE
Create a detailed file named:
SYSTEM_ARCHITECTURE.md
This document must explain exactly how Restaurant OS will be engineered, how its modules will interact, how data will flow through the platform, and how the architecture will support future expansion.
Do not write a generic software architecture document.
Design the architecture specifically for the requirements in the supplied Restaurant OS PRD.
2. ARCHITECTURAL PRINCIPLES
Use these foundational decisions:
* Multi-tenant SaaS architecture from day one.
* Modular monolithic backend initially.
* Clear domain boundaries.
* PostgreSQL as the primary database.
* REST APIs for standard application communication.
* WebSockets or an appropriate realtime mechanism for live operations.
* Event-driven background processing.
* Redis for caching and job coordination where appropriate.
* Provider-independent AI infrastructure.
* API-first external integrations.
* Strict tenant and branch isolation.
* Strong transactional consistency.
* Auditability and observability.
Do not introduce microservices unnecessarily.
If you recommend changing any foundational technology decision, explain the reason, alternatives and trade-offs.
3. REQUIRED DOCUMENT STRUCTURE
A. Architecture Overview
* Product architecture.
* Logical architecture.
* Deployment architecture.
* Infrastructure overview.
* Architectural principles.
* Technology decisions and justification.
B. System Component Architecture
Design the boundaries and responsibilities of:
1. Identity and Authentication.
2. Organization and Tenant Management.
3. Branch Management.
4. User and RBAC Management.
5. Menu Management.
6. Product Catalog.
7. Pricing and Promotions.
8. Customer Experience.
9. QR Code Management.
10. Table and Session Management.
11. Cart and Checkout.
12. Order Management.
13. Kitchen Display System.
14. POS.
15. Payment Management.
16. Inventory.
17. Recipe and BOM Management.
18. Procurement and Suppliers.
19. Customer Management.
20. Reviews and Feedback.
21. Employee Management.
22. Analytics and Reporting.
23. Multi-Branch Intelligence.
24. AI Intelligence and Tool Execution.
25. Notification System.
26. Subscription and Billing.
27. Audit and Observability.
28. External Integrations.
For each module, define:
* Responsibility.
* Owned data.
* Public interfaces.
* Dependencies.
* Events published.
* Events consumed.
* Permissions required.
* Failure-handling strategy.
C. Module Boundaries and Communication Contracts
Define:
* Which modules can communicate directly.
* Which interactions require domain events.
* How shared data is accessed.
* Which module owns each business operation.
* How circular dependencies are prevented.
* How module contracts are versioned.
Provide a module dependency matrix.
D. Complete System Data Flow
Document actual end-to-end flows:
1. QR scan to completed customer order.
2. Order to kitchen preparation.
3. Order completion to inventory deduction.
4. Sale to financial analytics.
5. Ingredient stockout to purchasing workflow.
6. Customer review to feedback analytics.
7. Multi-branch reporting.
8. AI question to verified business answer.
9. AI recommendation to human-approved action.
10. Payment failure and recovery.
Include Mermaid diagrams for important workflows.
E. API Architecture
Define:
* API versioning.
* REST conventions.
* Authentication.
* Authorization.
* Request validation.
* Error response format.
* Pagination.
* Filtering.
* Idempotency.
* Rate limiting.
* Webhook verification.
* Realtime communication contracts.
Provide representative API endpoint contracts for every major domain.
Do not implement the complete application.
F. Multi-Tenancy and Security
Specify:
* Tenant identification.
* Organization isolation.
* Branch-level authorization.
* Database-level security.
* Row-Level Security strategy where appropriate.
* RBAC.
* Audit logging.
* Session management.
* Payment security.
* AI tool authorization.
* Protection against cross-tenant data access.
G. AI Architecture
Design a complete intelligence layer.
Include:
* LLM provider abstraction.
* Model routing.
* Tool registry.
* Tool authorization.
* Context retrieval.
* Structured outputs.
* Analytical query execution.
* AI action approval.
* Conversation persistence.
* Audit records.
* Prompt injection protection.
* Cost and usage management.
* Evaluation and monitoring.
AI must not directly modify the transactional database.
All sensitive actions must pass through authorized business services.
H. Realtime and Event Infrastructure
Define:
* Event architecture.
* Event naming.
* Event envelopes.
* Outbox pattern.
* Retry strategy.
* Duplicate event handling.
* Dead-letter handling.
* Event ordering requirements.
* WebSocket authorization.
* Reconnection and synchronization.
I. Offline and Reliability Architecture
Design operational resilience for:
* Internet interruptions.
* Kitchen disconnections.
* Duplicate order submissions.
* Payment provider failures.
* Realtime synchronization failures.
* Background job failures.
* Database outages.
Clearly distinguish which operations can safely run offline and which cannot.
J. Infrastructure and Deployment
Define:
* Development environment.
* Staging environment.
* Production environment.
* Docker architecture.
* CI/CD.
* Database backups.
* Disaster recovery.
* Monitoring.
* Logging.
* Secrets management.
* Scaling strategy.
K. Architectural Evolution
Explain how the architecture can evolve from an initial SaaS platform into a large multi-branch restaurant operating ecosystem.
Identify future extraction candidates for independent services.
4. QUALITY REQUIREMENTS
* Every architectural decision must have a clear justification.
* Avoid vague statements.
* Avoid unnecessary abstraction.
* Make module ownership explicit.
* Include diagrams wherever they improve understanding.
* Identify architectural risks.
* Document unresolved decisions.
* Do not invent product requirements that contradict the PRD.
* Distinguish confirmed decisions from recommendations.
5. DELIVERABLE
Produce a complete, technically detailed SYSTEM_ARCHITECTURE.md.
It must be useful to backend developers, frontend developers, AI coding agents, infrastructure engineers and future technical leaders.
Do not produce DATABASE_SCHEMA.md or DEVELOPMENT_MASTER_PLAN.md.
Do not start implementing the application.
Your only deliverable is SYSTEM_ARCHITECTURE.md.
