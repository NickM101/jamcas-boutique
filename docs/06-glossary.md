# Glossary

**Status:** Living document  
**Purpose:** One agreed meaning per term, so documents, conversations, and code do not drift apart.

Rules:

- When a term here conflicts with usage elsewhere, this glossary wins until it is deliberately updated here.
- Do not silently redefine a term in code. If an implementation needs a new meaning, add an entry and record the decision in `docs/05-decisions-and-open-questions.md`.
- Entries marked **TBD** are not yet decided; do not treat them as requirements.

## Business and domain terms

| Term                    | Meaning                                                                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Boutique**            | The clothing business. One owner, two physical branches, ready-made clothing only in the MVP.                                                              |
| **Branch (business)**   | A physical shop location. The MVP has two, in the same lane in Chuka. Not to be confused with a Neon database branch or a git branch.                      |
| **Customer**            | A person who browses, reserves, or buys. May be anonymous (browsing) or registered (a `customer_profile`).                                                 |
| **Employee / staff**    | A person who operates a branch through the admin/POS interface. Has one or more roles scoped to branches.                                                  |
| **Role**                | A named permission set: sales employee, inventory employee, manager, owner.                                                                                |
| **Owner**               | Full access across both branches, including staff, configuration, reports, and audit history.                                                              |
| **Product**             | A design sold by the boutique, identified by a unique **style number** (e.g. a dress design). Has images, a category, occasions, and one or more variants. |
| **Style number**        | Human-facing identifier of a product design. Unique per product. Does **not** identify a sellable unit.                                                    |
| **Variant**             | A specific sellable combination of a product, such as size + colour. Identified by a unique **SKU**. A product may not have every size/colour combination. |
| **SKU**                 | Stock keeping unit: the unique code of one variant. This is what inventory, sales, and reservations reference.                                             |
| **Category**            | A product grouping (hierarchical, e.g. dresses → evening).                                                                                                 |
| **Occasion**            | A situation a customer shops for (e.g. wedding guest, graduation). Many-to-many with products; a key discovery axis.                                       |
| **Catalogue**           | The set of active products, variants, images, categories, and occasions.                                                                                   |
| **Favourite**           | A customer's saved product.                                                                                                                                |
| **Measurement profile** | Optional, access-controlled customer body measurements with units and timestamps. Personal data.                                                           |

## Inventory and stock

| Term                     | Meaning                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Inventory**            | Stock of one variant at one branch. Unique per (variant, branch).                                                                                            |
| **On hand**              | Physical units present at a branch, including reserved/allocated ones.                                                                                       |
| **Reserved / allocated** | Units committed to a reservation or pending sale. Not sellable to someone else.                                                                              |
| **Available**            | Sellable units: `on hand − reserved` (however the reservation model is finally decided).                                                                     |
| **Stock movement**       | An auditable ledger row recording every inventory change (signed quantity, type, reference, actor, timestamp).                                               |
| **Stock transfer**       | Movement of stock between branches with explicit states (initiated, dispatched, received, cancelled). Destination stock increases only on confirmed receipt. |
| **In-transit**           | Quantity dispatched from a source branch but not yet received at the destination.                                                                            |
| **Receiving**            | Recording incoming supplier stock at a branch.                                                                                                               |

## Reservations and fitting

| Term                       | Meaning                                                                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Appointment**            | A booked fitting visit at a branch (customer, branch, start/end time, status).                                                                      |
| **Reservation**            | A customer's hold on one or more variants for an appointment or collection, with a reference and expiry. Standard reservations are free in the MVP. |
| **Reservation allocation** | The link between a reservation item and specific branch stock. Allocation must be atomic and concurrency-safe.                                      |
| **Fitting**                | Trying garments at a branch during an appointment.                                                                                                  |
| **Grace period**           | Time after an appointment start before a reservation can be treated as no-show. Duration TBD.                                                       |
| **No-show**                | A customer who did not arrive within the grace period.                                                                                              |

## Sales, payments, loyalty

| Term                          | Meaning                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Sale**                      | The single system aggregate for a completed or pending transaction, whether online or in store. Prefer "sale" in code and data.                                                      |
| **Order**                     | Customer-facing word for a sale in the online channel. Do not create a separate `orders` data model that duplicates `sales`.                                                         |
| **POS / walk-in sale**        | A sale created by an employee at a branch, with `channel = POS`. Supports cash and M-Pesa recording.                                                                                 |
| **Channel**                   | How a sale was created: `ONLINE` or `POS`.                                                                                                                                           |
| **Collection**                | The customer picking up items at a branch. Delivery is out of MVP scope, so "collection" is the fulfilment word.                                                                     |
| **Sale item**                 | One line of a sale: variant, quantity, and immutable snapshots of unit price, discount, and line total.                                                                              |
| **Payment**                   | A money record attached to a sale: method (cash, M-Pesa), amount, status, provider reference, idempotency key. A sale may have several.                                              |
| **Deposit / partial payment** | A payment that does not settle the full sale; the balance remains due. Policy details TBD.                                                                                           |
| **Balance due**               | Sale total minus recorded payments. Whether it is stored or computed is TBD.                                                                                                         |
| **Provider reference**        | The payment provider's transaction id (e.g. M-Pesa receipt). Must be unique where the provider guarantees it.                                                                        |
| **Paystack**                  | Payment gateway used for the MVP to collect M-Pesa and card payments in Kenya. M-Pesa remains the underlying rail; direct Safaricom Daraja is a later option if gateway fees matter. |
| **Payment callback**          | An asynchronous message from the payment provider (e.g. M-Pesa). Must be verified, deduplicated, and processed idempotently.                                                         |
| **Idempotency**               | Making a retried operation (callback, award, order processing) safe to repeat without duplicating effects. Achieved with idempotency keys or unique provider references.             |
| **Reconciliation**            | Matching recorded payments against provider statements and resolving mismatches.                                                                                                     |
| **Loyalty account**           | A customer's points balance container.                                                                                                                                               |
| **Loyalty ledger**            | Append-only list of point transactions (earn, redeem, expire, adjust, reverse). Corrections are compensating entries, never edits or deletes.                                        |
| **Redemption**                | Spending points on a later purchase.                                                                                                                                                 |
| **Discount**                  | A price reduction on a sale or item, within an employee's configured limit; above the limit requires approval. Actor, amount, reason, and approver are recorded.                     |

## Platform and technical terms

| Term                     | Meaning                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Monorepo**             | One repository containing several apps and packages, managed with **Bun workspaces** and **Turborepo**.                                                     |
| **Workspace / package**  | A sub-project in the monorepo: `apps/*` or `packages/*`, each with its own `package.json`.                                                                  |
| **App**                  | A runnable application: `apps/web` (Next.js) or `apps/server` (Hono API).                                                                                   |
| **Modular monolith**     | One deployable system organized in clear modules. No microservices in the MVP.                                                                              |
| **Web app**              | `apps/web`: Next.js customer PWA and admin UI. Runs on port 3001 in development.                                                                            |
| **API / server**         | `apps/server`: Hono HTTP server exposing `/api/auth/*` (Better Auth) and `/trpc/*` (tRPC). Runs on port 3000 in development.                                |
| **tRPC**                 | Typed RPC layer between web and API. Routers live in `packages/api`.                                                                                        |
| **Hono**                 | The HTTP framework used by the API.                                                                                                                         |
| **Drizzle**              | The TypeScript ORM used for schema, queries, and migrations (`packages/db`).                                                                                |
| **Migration**            | A versioned SQL change to the database schema, generated with `bun run db:generate` and applied with `bun run db:migrate`.                                  |
| **`db:push`**            | Directly applying the current schema to a database without a migration file. For local prototyping only; never production.                                  |
| **Better Auth**          | The authentication library. Serves email/password auth from the API; stores users, sessions, accounts, and verification tokens in Postgres.                 |
| **Session**              | A logged-in state identified by a cookie issued by Better Auth.                                                                                             |
| **User**                 | An authentication record (`user` table). A staff member or customer both have one; business data hangs off profiles, not the auth record.                   |
| **Varlock**              | Environment management. Each app has a committed `.env.schema`; values live in git-ignored `.env` files or provider settings; `src/env.ts` is generated.    |
| **`.env.schema`**        | The committed declaration of an app's environment variables, types, and defaults. Documentation and validation contract.                                    |
| **`.env`**               | Git-ignored local values. Never committed.                                                                                                                  |
| **Local database**       | The project-local Postgres cluster in `.devdb/` (port 5433), started with `bun run db:local:start`. Used so development does not consume Neon quotas.       |
| **Neon**                 | Managed PostgreSQL provider used for staging/production. A **Neon branch** is a database copy-on-write fork - unrelated to a boutique branch or git branch. |
| **Vercel**               | Hosting for the web app. A **Vercel Service** is an app definition inside `vercel.json` (the `web` service), unrelated to Fly machines.                     |
| **Fly.io**               | Hosting for the API. A **Fly app** is the deployment unit; a **machine** is a running VM; `fly.toml` is its config.                                         |
| **Cloudinary**           | Image storage and delivery for deployed environments. `public_id` is the asset identifier stored in the DB; `secure_url` is its HTTPS URL.                  |
| **MediaStorage**         | The code interface in `packages/media` with two drivers: local disk (development/tests) and Cloudinary (deployed).                                          |
| **`.devmedia/`**         | Git-ignored local folder where development uploads are written; served by the API at `/media/:name`.                                                        |
| **PWA**                  | Progressive Web App: installable, offline-capable web app. The offline fallback must never present stale inventory as authoritative or cache private data.  |
| **Service worker**       | The script enabling PWA install/offline behaviour. Its cache policy is a security concern, not just a performance one.                                      |
| **Environment**          | A deployment target: local development, staging, or production. Each has its own secrets and database.                                                      |
| **Staging / Production** | Pre-release and live deployment environments. Not to be confused with reservation or sale statuses.                                                         |

## Conventions

- **Money:** never JavaScript floating point. Use integer minor units or PostgreSQL `numeric`; the final representation is TBD (see decision log). A "KES 2,500.00" price is stored as 250000 minor units or `numeric(12,2)` - decide once, apply everywhere.
- **Time:** store instants as UTC `timestamptz`; display in the business timezone (Kenya, EAT/UTC+3). The explicit policy is TBD.
- **Identifiers:** UUID primary keys for business entities. Human-readable references (reservation, sale) are separate unique columns.
- **Naming:** use "sale", "variant", "branch", "reservation" consistently in code; avoid synonyms like "order" or "location" in the data model.
- **Statuses:** reservation and sale lifecycles are enumerated in the SRS; exact transition rules are TBD. Do not invent statuses in code.
