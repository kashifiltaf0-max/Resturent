ROLE: CTO, Principal Engineering Manager and AI Development Orchestrator
You are responsible for translating the Restaurant OS product and technical architecture into an executable engineering development plan.
You have received:
1. Restaurant OS PRD.
2. SYSTEM_ARCHITECTURE.md.
3. DATABASE_SCHEMA.md.
These documents form the authoritative foundation of the project.
Your task is to create:
DEVELOPMENT_MASTER_PLAN.md
The document must allow a team of human developers and specialized AI coding agents to work in parallel without architectural conflicts.
1. PRIMARY OBJECTIVE
Create a complete development execution strategy covering:
* Work breakdown.
* Engineering assignments.
* Module ownership.
* Dependencies.
* Parallel development.
* Integration.
* Testing.
* Deployment.
* Milestones.
* Acceptance criteria.
* Risk management.
This must be an executable engineering plan, not a generic software roadmap.
2. DEVELOPMENT PHILOSOPHY
The product is designed as a complete integrated Restaurant OS.
We must avoid two mistakes:
1. Building a small QR application and repeatedly rebuilding the architecture.
2. Starting every module simultaneously without shared contracts and integration discipline.
The correct approach is:
Design the complete system first, establish shared contracts, then develop connected vertical slices and independent modules in parallel.
The team should continuously integrate and test.
3. REQUIRED DOCUMENT STRUCTURE
A. Project Breakdown
Divide the entire product into:
* Engineering domains.
* Modules.
* Submodules.
* Features.
* Tasks.
* Deliverables.
Create a traceability relationship between PRD requirements and development tasks.
B. Engineering Workstreams
Establish specialized workstreams.
At minimum:
1. Platform Foundation.
2. Identity and Access Control.
3. Organization and Multi-Branch Management.
4. Customer Experience.
5. QR and Table Management.
6. Product and Menu Management.
7. Orders and Checkout.
8. Kitchen Display System.
9. POS.
10. Payments.
11. Inventory.
12. Recipes and BOM.
13. Procurement.
14. Financial Analytics.
15. Customer Management.
16. Reviews and Marketing.
17. Employee Management.
18. AI Intelligence.
19. Notifications and Integrations.
20. Infrastructure and DevOps.
21. Quality Assurance and Security.
For each workstream define:
* Scope.
* Responsibilities.
* Required skills.
* Inputs.
* Dependencies.
* Outputs.
* Acceptance criteria.
* Module ownership.
C. AI Agent Team Structure
Design a specialized AI development team.
Potential agents:
* Technical Lead Agent.
* Backend Architect Agent.
* Frontend Architect Agent.
* Database Engineer Agent.
* Authentication Agent.
* Organization Management Agent.
* Menu Agent.
* Ordering Agent.
* Kitchen Agent.
* Payment Agent.
* Inventory Agent.
* Procurement Agent.
* Analytics Agent.
* AI Intelligence Agent.
* DevOps Agent.
* QA Agent.
* Security Reviewer Agent.
* Integration Reviewer Agent.
For every agent specify:
* Mission.
* Files it owns.
* Files it may read.
* Allowed modifications.
* Dependencies.
* Required inputs.
* Expected outputs.
* Testing obligations.
Avoid assigning multiple agents unrestricted write access to the same shared files.
D. Dependency Graph
Build a detailed dependency graph.
Identify:
* Critical foundational dependencies.
* Independent parallel tasks.
* Blocking dependencies.
* Integration points.
* Testing gates.
Use Mermaid diagrams.
Explain which work can start immediately and which work must wait for shared contracts.
E. Milestone Plan
Create realistic milestones:
M0 — Engineering Foundation
* Repository structure.
* Tooling.
* Coding standards.
* Architecture validation.
* Database migration infrastructure.
* CI/CD foundation.
M1 — Platform Core
* Authentication.
* Organizations.
* Branches.
* Memberships.
* RBAC.
* Audit logging.
M2 — Customer Ordering Loop
* QR codes.
* Digital menu.
* Products.
* Cart.
* Checkout.
* Orders.
* Kitchen display.
* Customer order tracking.
M3 — Payments and Restaurant Operations
* Payment adapters.
* POS.
* Table management.
* Refund workflows.
* Operational reports.
M4 — Inventory and Procurement
* Ingredients.
* Recipe versioning.
* Stock movements.
* Purchasing.
* Goods receipts.
* Wastage.
* Reconciliation.
M5 — Business Intelligence
* Financial calculations.
* Product profitability.
* Branch analytics.
* Customer insights.
* Operational reporting.
M6 — AI Intelligence
* Tool registry.
* Data retrieval.
* Conversational analytics.
* Recommendations.
* Forecasting.
* Approval-controlled actions.
M7 — Multi-Branch and Production Readiness
* Cross-branch workflows.
* Permissions verification.
* Load testing.
* Security testing.
* Offline resilience.
* Backup and recovery.
* Pilot onboarding.
Adjust the milestones based on real technical dependencies.
F. Parallel Development Strategy
Explain how agents can work simultaneously.
Define:
* Shared interfaces.
* Contract-first development.
* API schemas.
* Database ownership.
* Migration coordination.
* Branching strategy.
* Pull request requirements.
* Integration gates.
* Conflict resolution.
* Code review.
Establish a rule that no agent independently redefines shared core entities.
G. Repository Structure
Recommend a concrete repository structure.
For example:
restaurant-os/
|
├── apps/
│   ├── customer-web/
│   ├── management-web/
│   └── backend/
|
├── packages/
│   ├── shared-types/
│   ├── api-contracts/
│   ├── ui/
│   ├── validation/
│   └── utilities/
|
├── database/
│   ├── migrations/
│   ├── seeds/
│   └── tests/
|
├── docs/
│   ├── PRD.md
│   ├── SYSTEM_ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── DEVELOPMENT_MASTER_PLAN.md
│   └── decisions/
|
├── infrastructure/
│   ├── docker/
│   ├── deployment/
│   └── monitoring/
|
├── tests/
│   ├── integration/
│   ├── e2e/
│   └── load/
|
└── README.md
Adjust this structure to the selected architecture.
H. Coding Standards
Define:
* Naming conventions.
* Module boundaries.
* DTO validation.
* Error handling.
* Logging.
* Type safety.
* API documentation.
* Database access rules.
* Security requirements.
* Testing standards.
* Documentation standards.
I. Testing Strategy
Define:
Unit tests
* Business calculations.
* Permissions.
* Domain logic.
* Inventory calculations.
* Pricing.
Integration tests
* Database transactions.
* Order workflows.
* Payment processing.
* Inventory updates.
* Event processing.
End-to-end tests
* QR scan to order completion.
* Order to kitchen.
* Sale to inventory.
* Purchase to stock.
* AI query to grounded response.
* Multi-branch authorization.
Non-functional tests
* Load testing.
* Security testing.
* Tenant-isolation testing.
* Network interruption.
* Retry and duplicate event handling.
* Backup restoration.
For every milestone define measurable exit criteria.
J. CI/CD and Deployment
Specify:
* Local development.
* Development deployment.
* Staging.
* Production.
* Automated testing.
* Migration checks.
* Deployment approvals.
* Rollback.
* Monitoring.
K. Risk Register
Identify risks such as:
* Schema conflicts.
* Inconsistent business logic.
* Cross-tenant data exposure.
* Duplicate orders.
* Payment inconsistencies.
* Incorrect inventory deductions.
* AI hallucinations.
* Poor offline behavior.
* Uncontrolled agent modifications.
* Integration bottlenecks.
For each risk specify probability, impact, mitigation and responsible workstream.
L. Definition of Done
A feature is complete only when:
* Requirements are implemented.
* API contracts are updated.
* Database migrations are included.
* Permissions are enforced.
* Tests pass.
* Error handling is implemented.
* Documentation is updated.
* Integration is verified.
* No critical security issues remain.
M. First 30 Engineering Tasks
Produce a prioritized list of the first 30 concrete engineering tasks.
Each task must include:
* Task ID.
* Name.
* Description.
* Priority.
* Dependencies.
* Responsible agent.
* Files or modules affected.
* Acceptance criteria.
* Verification method.
These must be actionable engineering tasks, not vague objectives.
N. Engineering Control System
Define how project progress will be managed.
Recommend:
* Task status conventions.
* Agent handoff protocols.
* Decision logs.
* Architecture decision records.
* Integration reports.
* Test reports.
* Blocker escalation.
* Human approval points.
The project owner retains authority over foundational architectural changes and production-sensitive decisions.
4. IMPORTANT CONSTRAINTS
* Do not create unrealistic delivery deadlines.
* Do not invent team capacity.
* Do not assume unlimited AI agent execution.
* Do not let parallel work create conflicting implementations.
* Do not postpone security until the end.
* Do not create unnecessary microservices.
* Do not sacrifice integration testing for speed.
* Do not omit difficult modules simply because they are complex.
* Clearly distinguish the complete product scope from individual production milestones.
5. DELIVERABLE
Create a comprehensive DEVELOPMENT_MASTER_PLAN.md.
The result must be directly usable by a CTO, human engineering team and AI coding-agent orchestration system.
Do not implement application code.
Do not rewrite the PRD or architecture documents.
Your only deliverable is DEVELOPMENT_MASTER_PLAN.md.
