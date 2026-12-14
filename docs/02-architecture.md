# Solution Architecture

**Status:** Proposed baseline

## 1. Architectural style

Use a **modular monolith**. Do not split into microservices for the MVP. Keep business logic independent of the Next.js UI so a future mobile client can reuse the API.

## 2. Technology decisions

In place in this repository:

- Bun + Turborepo monorepo (`apps/*`, `packages/*`), Biome for lint/format.
- Next.js + React + TypeScript: customer PWA and admin interface (`apps/web`).
- Hono: HTTP API layer (`apps/server`), serving Better Auth and tRPC.
- tRPC: typed API contract between web and server (`packages/api`).
- PostgreSQL: primary relational datastore (Neon).
- Drizzle ORM: typed schema, queries, and migrations (`packages/db`).
- Better Auth: authentication, Drizzle-backed in `packages/auth`.
- Zod: request and domain input validation.
- Tailwind CSS and shadcn/ui: UI styling and components (`packages/ui`).
- Varlock: per-app environment schema and validation.
- Vercel: web hosting (see `docs/04-deployment.md`).

Selected direction, not yet implemented:

- Serwist: candidate service-worker/PWA implementation; validate compatibility with selected Next.js version.
- Cloudinary: product image upload, transformation, optimisation, and delivery.
- Paystack: payment gateway for M-Pesa and card collection (MVP); direct Safaricom Daraja is a later cost optimisation.
- Cloudflare: DNS/DNSSEC and Turnstile.
- Vercel Cron: scheduled tasks (reservation expiry, reconciliation).

## 3. Logical modules

- Identity and access control
- Branches and employee assignments
- Catalogue (products, style numbers, variants, categories, occasions, images)
- Inventory and stock transfers
- Customers and measurements
- Appointments and reservations
- Sales, POS, and order fulfilment/collection
- Payments and reconciliation
- Loyalty ledger
- Engagement and recommendations
- Notifications
- Audit and reporting

## 4. Actual repository structure

```text
jamcas-boutique/
  apps/
    web/                  # Next.js customer PWA + admin UI
      src/app/            # routes ((store), (auth), admin groups to be added)
      src/components/
      src/lib/
    server/               # Hono API: /api/auth/* (Better Auth), /trpc/*
  packages/
    api/                  # tRPC router and business logic entry points
    auth/                 # Better Auth configuration (Drizzle adapter)
    db/                   # Drizzle schema, migrations, database client
    media/                # MediaStorage interface: local disk (dev) + Cloudinary (deployed)
    ui/                   # shared shadcn/ui primitives and styles
    config/               # shared TypeScript config
  scripts/                # deployment/env tooling
  docs/                   # product, architecture, database, deployment docs
  .opencode/skills/       # reusable agent workflows
```
Domain code (`features/`) should be introduced inside `apps/web`/`packages/api` as real modules appear; do not create empty abstractions without a use case.

## 5. Key architectural rules

- UI components must not contain authoritative business rules.
- Validate inputs at API boundaries and enforce critical invariants in PostgreSQL.
- Use explicit domain services for inventory allocation, sale completion, payment reconciliation, and loyalty posting.
- Keep external provider adapters behind interfaces.
- Never trust browser-submitted prices, payment status, role, branch scope, or available stock.
- Use database transactions and row-level locking or an equivalent concurrency-safe strategy for inventory allocation.
- Use idempotency keys and unique provider references for payment callbacks.
- Preserve immutable financial snapshots and append-only ledger/audit records.
- Separate public cacheable catalogue content from private customer/admin data.

## 6. Critical workflows

### Reservation

Validate branch, appointment capacity, variant and quantity; lock inventory rows; calculate available stock; create reservation and allocations in one transaction. Expiry/cancellation must release allocation exactly once.

### Sale/POS

Validate current price and discount authority server-side; lock inventory rows; create sale and immutable sale items; record payment; decrement physical stock at the correct lifecycle point; post stock movement and loyalty ledger entries idempotently.

### Stock transfer

Reserve/dispatch source quantity according to transfer state; record in-transit quantity; add destination stock only on confirmed receipt. Define loss/damage handling before implementation.

### Payment callback

Verify provider callback authenticity using the provider's supported mechanism; persist callback event; enforce idempotency; reconcile amount, account/reference, and sale; update payment/sale state transactionally.

## 7. Decisions requiring validation

- Where the Hono API is hosted in production and how requests reach it (open; see `docs/04-deployment.md`).
- Appointment capacity model (per fitting room/employee/time slot or fixed branch capacity).
- Whether a physical unit is uniquely tracked or stock is quantity-based. Current baseline assumes quantity-based stock by variant and branch.
- Sale lifecycle and exact moment inventory becomes sold.
- Refund, return, exchange, and loyalty reversal workflows.
