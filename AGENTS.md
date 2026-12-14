# Project Instructions

## Product context

Build a mobile-first, installable PWA for a ready-made clothing boutique business operating two physical branches in the same lane in Chuka, Kenya. Customers discover outfits for occasions, buy online, or reserve outfits for physical fitting. Employees handle daily operations; the owner oversees both branches.

## Source of truth

Before implementing a feature, consult the relevant documents:

- `docs/00-project-overview.md`
- `docs/01-srs.md`
- `docs/02-architecture.md`
- `docs/03-database-design.md`
- `docs/04-deployment.md`
- `docs/05-decisions-and-open-questions.md`
- `docs/06-glossary.md`

If code and documentation disagree, do not guess. Identify the conflict and propose a documented decision.

## Engineering principles

- Prefer a modular monolith. Do not introduce microservices without an approved architectural decision.
- Use TypeScript end-to-end.
- Keep business logic independent of React and Next.js UI components.
- Treat PostgreSQL constraints and transactions as correctness mechanisms, not merely application-level validation.
- Use decimal-safe representations for money. Never use JavaScript floating-point arithmetic for monetary calculations.
- Use idempotency for payment callbacks, order processing, loyalty awards, and other retried operations.
- Preserve historical sale prices and transaction records.
- Every inventory change must be traceable.
- Protect against concurrent sales and reservations consuming the same stock.
- Use least-privilege authorization for employees and branch access.
- Do not expose secrets in client bundles or logs.
- Do not cache customer-specific, payment, checkout, or live inventory data in public service-worker caches.
- Collect only necessary customer data. Treat measurements and engagement history as personal data and restrict access appropriately.

## Workflow

1. Inspect the existing repository before changing it.
2. Read the relevant specification and identify assumptions.
3. Propose a small implementation plan before broad changes.
4. Implement in small, reviewable increments.
5. Add or update tests for business rules and failure cases.
6. Run relevant formatting, lint, typecheck, tests, and build commands that exist in the repository.
7. Report what changed, what was tested, and any remaining risks.

## Database and migrations

- Never edit production data manually as a routine deployment step.
- Migrations must be reviewed and must preserve existing data.
- Prefer additive migrations; use expand-and-contract for breaking changes.
- Add database constraints for uniqueness, valid quantities, and referential integrity.
- Every invariant stated in the docs must be enforced by a database constraint (unique, FK, check, not null) or index in the same migration as the table. Use the helpers in `packages/db/src/schema/columns.ts` and run `bun run db:check` before committing schema changes.
- Inventory allocation and payment/loyalty side effects must be transactionally safe.
- Do not invent schema details where the database specification is unresolved; record the decision first.

## Scope discipline

MVP includes catalogue, occasions, two-branch inventory, stock transfers, customer profiles and measurements, reservations, online sales, POS/walk-in sales, payments, loyalty, basic personalised recommendations, engagement events, administration, and PWA installation.
Delivery management is deferred. Do not implement deferred features unless the owner explicitly changes scope.

## Communication

Be skeptical and specific. Call out trade-offs, security implications, concurrency risks, and operational complexity. Do not claim a feature is complete without tests or evidence.
