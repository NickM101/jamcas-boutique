# Architecture Decision Log and Open Questions

## Confirmed decisions

| ID    | Decision                                                                                                                                                       | Status                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| D-001 | Build a mobile-first installable PWA                                                                                                                           | Confirmed                                                |
| D-002 | Support two physical branches from MVP                                                                                                                         | Confirmed                                                |
| D-003 | Use Next.js, TypeScript, Hono, PostgreSQL, and Drizzle                                                                                                         | In place (plus tRPC, Better Auth, Bun, Turborepo, Biome) |
| D-004 | Use Cloudinary for image storage and delivery                                                                                                                  | Confirmed                                                |
| D-005 | Use Vercel for app hosting and Neon for PostgreSQL                                                                                                             | Web on Vercel configured; API hosting open (see Q21)     |
| D-006 | Use Cloudflare for DNS/DNSSEC and Turnstile                                                                                                                    | Confirmed direction                                      |
| D-007 | Use GitHub-based CI/CD with development, staging, production                                                                                                   | Confirmed                                                |
| D-008 | Occasional short maintenance windows are acceptable                                                                                                            | Confirmed                                                |
| D-009 | Ready-made clothing only for MVP                                                                                                                               | Confirmed                                                |
| D-010 | Style number identifies design; SKU identifies variant                                                                                                         | Confirmed                                                |
| D-011 | Include loyalty and basic personalised recommendations in MVP                                                                                                  | Confirmed                                                |
| D-012 | Include POS/walk-in sales in MVP                                                                                                                               | Confirmed                                                |
| D-013 | Support multi-item reservations, subject to stock and limits                                                                                                   | Confirmed                                                |
| D-014 | Support deposits/partial payments                                                                                                                              | Confirmed                                                |
| D-015 | Loyalty redemption on subsequent purchases                                                                                                                     | Confirmed                                                |
| D-016 | Employee discounts allowed within configured limits, with approval above limit                                                                                 | Confirmed                                                |
| D-017 | Standard reservations initially free; paid priority reservations deferred                                                                                      | Confirmed                                                |
| D-018 | Delivery management deferred                                                                                                                                   | Confirmed                                                |
| D-019 | Use tRPC between web and Hono API                                                                                                                              | In place                                                 |
| D-020 | Use Better Auth with Drizzle adapter                                                                                                                           | In place                                                 |
| D-021 | Bun runtime, Turborepo monorepo, Biome lint/format                                                                                                             | In place                                                 |
| D-022 | Varlock manages per-app environment schemas; Vercel env vars are the deployed source of truth                                                                  | In place                                                 |
| D-023 | Product documentation pack imported as the baseline source of truth                                                                                            | Confirmed                                                |
| D-024 | Deploy web on Vercel, API on Fly.io, database on Neon, images on Cloudinary                                                                                    | Confirmed                                                |
| D-025 | Use Paystack (M-Pesa, cards) instead of direct M-Pesa Daraja for MVP payments                                                                                  | Confirmed                                                |
| D-026 | Guardrails: CI (lint/typecheck/test/db-check/build), lefthook pre-commit (Biome, typecheck, gitleaks), PR template, Dependabot, default-secure tRPC procedures | In place                                                 |
| D-027 | Trunk-based branching on `master` with short-lived feature worktrees                                                                                           | Confirmed                                                |

## Recorded slice decisions

Confirmed by the owner on 2026-12-14. They govern the catalogue + inventory and
reservations slices.

| ID    | Decision                                                                                                                                                                                                                                      | Status    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| P-001 | Money is stored as integer minor units (KES cents) in Postgres and formatted only at the UI edge. No floating-point arithmetic.                                                                                                               | Confirmed |
| P-002 | MVP inventory is quantity-tracked per variant + branch (`inventory.quantity_on_hand`, `quantity_reserved`). Serialized garment tracking is deferred. `quantity_reserved` is a projection updated only inside allocation/release transactions. | Confirmed |
| P-003 | Products carry a base price; variants may override it and may carry an optional cost. Style number stays on the product, SKU on the variant.                                                                                                  | Confirmed |
| P-004 | No supplier or purchase-order management in MVP. Stock enters through audited `stock_movements` of type `RECEIPT` with an external reference.                                                                                                 | Confirmed |
| P-005 | Returns, exchanges and refunds are deferred until the return rules are defined; no return tables in this slice.                                                                                                                               | Confirmed |
| P-006 | Damaged, missing and display stock are represented as audited `ADJUSTMENT` movements with a reason code; display holds use reserved quantity.                                                                                                 | Confirmed |
| P-007 | MVP authorization uses Better Auth users plus `user_roles` (role enum `OWNER`/`MANAGER`/`SALES`/`INVENTORY`, optional branch scope; `NULL` branch scope means all branches). No fine-grained permissions table yet.                           | Confirmed |
| P-008 | Stock transfers use single receipt in MVP (no partial receiving). Destination stock increases only when receipt is confirmed.                                                                                                                 | Confirmed |
| P-009 | Test stack: `bun test` for packages, Vitest + Testing Library for React components, Playwright for end-to-end flows.                                                                                                                          | Confirmed |

| R-001 | Appointment capacity is per branch with configurable opening hours and slot length (defaults: Mon-Sat 09:00-18:00, 45-minute slots, capacity 2 concurrent fittings). Capacity is enforced transactionally with a branch advisory lock plus an overlapping-appointment count. | Confirmed |
| R-002 | OWNER/MANAGER may override reservation status or allocate manually, with a mandatory audit reason in the append-only status history. Customers may only cancel their own reservation. | Confirmed |
| R-003 | Stock is held from reservation creation until appointment end + 30-minute grace; unconfirmed reservations expire after 24 hours. Both configurable per branch. | Confirmed |
| R-004 | No take-home hold after fitting. Completing a fitting without a sale releases the allocation; sale conversion arrives with the sales slice. | Confirmed |
| R-005 | Reservations require a signed-in customer and reference a minimal customer_profiles row; guest/phone reservations are deferred. | Confirmed |
| R-006 | Reservation lifecycle: CONFIRMED by default (confirmation workflow off), READY -> COMPLETED or NO_SHOW; CANCELLED/EXPIRED release stock exactly once. Expiry is an idempotent service + script with cron wiring later. | Confirmed |

Sales + payments slice decisions. Confirmed by the owner; open questions 10-14 were answered by these defaults.

| ID    | Decision                                                                                                                                                                                                                                                                                                                      | Status    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| S-001 | Online orders are confirmed only after full payment. Deposits and partial payments are recorded at POS in MVP; an online checkout always pays the full total.                                                                                                                                                                 | Confirmed |
| S-002 | A sale may have multiple payments. `sales.amount_paid_minor` is a stored projection maintained in the same transaction as successful payment rows, and `balance_due_minor` is a generated column. Overpayment is rejected by a database check. No customer credit or due dates in MVP.                                        | Confirmed |
| S-003 | POS payment methods at launch are CASH and MPESA, recorded by staff. Online payments go through Paystack (D-025), which may present card or M-Pesa. A POS sale may be split across several CASH/MPESA payment rows (Q14).                                                                                                     | Confirmed |
| S-004 | Returns and exchanges are accepted within 14 days of a completed sale and refunded to the original tender. Sellable items return to stock; damaged items do not. Refunds are separate append-only rows and loyalty earned on the returned amount is reversed with compensating entries; payments are never edited or deleted. | Confirmed |
| S-005 | Sale lifecycle: PENDING_PAYMENT -> PAID -> COMPLETED, plus CANCELLED and EXPIRED. A POS sale is created, paid and completed in one transaction. An online sale holds stock while PENDING_PAYMENT, expires after a configurable hold (default 30 minutes), and is completed by staff at collection.                            | Confirmed |
| S-006 | Online stock holds reuse `inventory.quantity_reserved`, like reservations. Payment success consumes the hold (on-hand and reserved both decrease); cancellation or expiry releases it exactly once under row locks.                                                                                                           | Confirmed |
| S-007 | Discounts are line-level and order-level snapshots. `branch_settings.max_discount_percent` (default 10) bounds SALES employees; exceeding it requires OWNER/MANAGER. A reason is mandatory for every discount, and the actor is recorded in the status history.                                                               | Confirmed |
| S-008 | Converting a reservation to a sale consumes its held allocations (`CONSUMED`) instead of releasing them, deducting on-hand stock only (R-004).                                                                                                                                                                                | Confirmed |
| S-009 | Paystack is integrated behind a payment-provider interface. Webhooks verify the `x-paystack-signature` HMAC and are deduplicated by provider event id in `payment_events`; a mock provider is used locally and in tests when no secret key is configured.                                                                     | Confirmed |

Storefront product page decisions (2026-12-15).

| ID     | Decision                                                                                                                                                                                                                                                                                                                          | Status    |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| SD-001 | The storefront does not ask the customer to choose a branch. Stock is aggregated across active branches for display, and a fitting reservation silently uses the branch with the most available stock for the selected variant (ties by branch name). Branch management stays in the backoffice. | Confirmed |
| SD-002 | Fit and measurement guidance lives in a Measurements drawer on the product page: body guide in CM/IN plus how-to-measure. Per-article garment measurements are deferred until variants carry measurement data, so no numbers are invented. | Confirmed |
| SD-003 | The product page is a wide image gallery on the left and a compact, sticky details column on the right at `lg` and above; the details column fits the viewport without an inner scrollbar. Below `lg` the gallery and details stack. Add-to-bag and reservation success use motion that is skipped under `prefers-reduced-motion`. | Confirmed |
| SD-004 | Checkout does not ask for a collection branch either; the API receives one internally and the store hands the order over at the boutique. The product page adds one unit per click, and quantities are edited in the bag or on the checkout summary. | Confirmed |
| SD-005 | Out-of-stock sizes collect a WhatsApp number in `stock_notification_requests` (product, size, normalised phone, unique per combination). OWNER/MANAGER read the requests at `/staff/admin/stock-notifications`; no message is sent automatically. | Confirmed |

Loyalty slice decisions. Confirmed by the owner; open questions 15-17.

| ID    | Decision                                                                                                                                                                                                                                                                    | Status    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| L-001 | Points are earned only when a sale is fully settled (PAID/COMPLETED), on the net amount settled by non-loyalty tender (total minus loyalty redemption), after discounts. Pending or partly paid sales earn nothing.                                                         | Confirmed |
| L-002 | Default rule: 1 point per KES 100 settled (rounded down), 1 point = KES 1 redemption value, minimum redemption 100 points, at most 50% of a sale total, no point expiry in MVP. Rates live in `loyalty_rules` with effective dates so they can change without code changes. | Confirmed |
| L-003 | `loyalty_accounts.points_balance` is a projection updated in the same transaction as the append-only `loyalty_transactions` ledger. Awards are idempotent per sale (unique key), and reversals are compensating ledger rows, never edits or deletes.                        | Confirmed |
| L-004 | Redemption is tender: a `LOYALTY` payment row settles part of the sale and never earns points. It is available at POS and at online checkout; an online redemption is reserved during the payment hold and committed on payment success or released on expiry.              | Confirmed |
| L-005 | Engagement tracking, consent and retention (Q17) are deferred to the recommendations slice. The loyalty slice stores only the ledger entries needed to operate the programme.                                                                                               | Confirmed |

Measurements + recommendations slice decisions. Proposed defaults.

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                            | Status           |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| M-001 | Measurement profiles are dated snapshots (`customer_measurement_profiles`): bust, waist, hips, height, inseam, shoulder and sleeve as nullable 20-300 cm values plus notes. The latest snapshot is current and older ones are history. A `unit` (CM/IN) is the customer's display preference; values are always stored in centimetres.                                                                                              | Proposed default |
| M-002 | Access is restricted: customers read and write only their own measurements; OWNER/MANAGER may read them for customer support; SALES and INVENTORY have no access. No staff writes. Rows are deleted with the customer profile, and customers may delete their own history. No automatic expiry in MVP.                                                                                                                              | Proposed default |
| E-001 | Engagement events are recorded only for signed-in customers, with a notice on the account page and an opt-out stored on the customer profile. There is no anonymous tracking and no third-party analytics in MVP (Q17).                                                                                                                                                                                                             | Proposed default |
| E-002 | Recorded events: product view, product search, occasion view, category view, reservation created and sale completed. Store the customer profile, optional entity ids, a normalised search term and the timestamp; never IP addresses, user agents or free-form metadata.                                                                                                                                                            | Proposed default |
| E-003 | Events older than 90 days are deleted by an idempotent cleanup script (cron wiring later). Opting out stops new events and deletes the customer's existing events; opting back in starts fresh.                                                                                                                                                                                                                                     | Proposed default |
| E-004 | Recommendations are computed on demand from the last 90 days of events plus reservations and paid sales, using explainable rules (occasion affinity, recently viewed, in-stock only) with a human-readable reason. No ML and no sensitive attributes. Recommendation runs and their ranked, explained rows are persisted with a 24-hour TTL, invalidated when the customer's engagement changes, and cleaned up by the jobs runner. | Proposed default |

Administration slice decisions. Proposed defaults.

| ID    | Decision                                                                                                                                                                                              | Status           |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| A-001 | Administration lives under `/staff/admin`. Catalogue and branch settings are OWNER/MANAGER; user roles, branches and loyalty rules are OWNER-only.                                                    | Proposed default |
| A-002 | Products and variants are never hard-deleted once referenced: they are deactivated. SKUs stay unique, variant price overrides stay optional (P-003), and images are ordered with exactly one primary. | Proposed default |
| A-003 | Categories and occasions are editable; rows referenced by products are deactivated rather than deleted.                                                                                               | Proposed default |
| A-004 | Branch settings (hours, capacity, hold/expiry, discount ceiling, online hold) are edited by OWNER and readable by MANAGER. Creating branches is OWNER-only.                                           | Proposed default |
| A-005 | Loyalty rules are append-only and effective-dated: an edit inserts a new rule with a future effective date; historical rules are never updated. OWNER only.                                           | Proposed default |
| A-006 | User roles are managed by OWNER: assign or remove `user_roles` per user and branch, and refuse to remove the last OWNER. Accounts are created through Better Auth; admins only assign roles.          | Proposed default |
| A-007 | The customer directory is read-only for OWNER/MANAGER: profile, contact and reservation/sale counts. Measurements follow M-002.                                                                       | Proposed default |
| A-008 | Reports are read-only aggregates for OWNER/MANAGER over a date range: sales by branch/channel/day, top products, outstanding sale balances and reservation counts. No exports in MVP.                 | Proposed default |
| A-009 | Administrative mutations are written to an append-only `audit_logs` table (actor, action, entity type/id, before/after JSON, timestamp) in the same transaction.                                      | Proposed default |
| A-010 | Image uploads accept JPEG/PNG/WebP up to 5 MB, validated server-side by MIME type and size, stored through the media package (local driver in development, Cloudinary in production).                 | Proposed default |

PWA slice decisions. Proposed defaults.

| ID    | Decision                                                                                                                                                                                                                                                                                                                              | Status           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| W-001 | The web app is installable through a web manifest (standalone display, theme/background colours, 192 px and 512 px PNG icons including a maskable one) and a registered service worker.                                                                                                                                               | Proposed default |
| W-002 | A hand-written service worker (no build plugin) precaches only the offline shell and static assets. Navigations are network-first with an offline fallback page, and tRPC/API/auth responses and anything customer-specific are never cached. It is not registered in development by default (opt-in flag) to avoid HMR interference. | Proposed default |
| W-003 | Offline mode serves a static offline page for product, checkout, staff and account routes and never presents cached inventory as live. Checkout and payment actions are blocked offline; the UI does not claim availability it cannot verify.                                                                                         | Proposed default |
| W-004 | The install prompt uses `beforeinstallprompt` when the browser fires it, is dismissible, and remembers dismissal locally; iOS gets short "Add to Home Screen" instructions instead.                                                                                                                                                   | Proposed default |
| W-005 | The home page is editorial (hero, seasonal rows, occasion browser, gift wrapping, social, newsletter). Full catalogue browsing lives at `/shop`, and the filters in the second navbar always land there, so every result set has a shareable URL.                                                                                     | Confirmed        |
| W-006 | "Top sellers" is ranked by units sold on settled sales (`PAID`/`COMPLETED`) through the public catalogue sort. The ranking exposes only product data, never customer or sale records.                                                                                                                                                 | Confirmed        |
| W-007 | Newsletter signups are stored in `newsletter_subscribers`: email trimmed and lowercased, a case-insensitive unique index, length and format checks. The public subscribe endpoint is idempotent and does not reveal whether an address was already subscribed.                                                                        | Confirmed        |
| W-008 | Gift wrapping is a collection-in-branch service: the boutique wraps the outfit, holds it at the chosen branch, and the recipient collects it. No delivery flow is implied or promised.                                                                                                                                                | Confirmed        |

Notifications + operational wiring decisions. Proposed defaults.

| ID    | Decision                                                                                                                                                                                                                                                                                    | Status           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| N-001 | Notifications are persisted in a `notifications` table for every recipient (in-app inbox is the guaranteed channel) and delivered externally through a provider interface: a console provider locally/tests, and email (Resend) when `RESEND_API_KEY` is configured. SMS/push are deferred. | Proposed default |
| N-002 | MVP events: reservation confirmed/cancelled/ready/completed/expired/no-show, online sale paid/completed, payment received, appointment reminders, and staff notices for new reservations and online sales at their branch.                                                                  | Proposed default |
| N-003 | Each notification has a unique dedupe key (e.g. `RESERVATION_READY:<id>`, `REMINDER:<appointmentId>`), is written inside the originating transaction, and is delivered asynchronously by an idempotent dispatch job that retries pending/failed rows and never resends sent ones.           | Proposed default |
| N-004 | Customers can list their notifications, see an unread count and mark them read. Notifications are retained 180 days and then deleted by the cleanup job.                                                                                                                                    | Proposed default |
| N-005 | Push and SMS notification channels are out of scope; in-app notifications plus email (Resend) remain the delivery channels.                                                                                                                                                                 | Confirmed        |
| O-001 | Scheduled maintenance runs through one `jobs` runner script (reservation expiry, online sale expiry, appointment reminders, notification dispatch, engagement cleanup) so a single cron entry covers operations; the scripts stay individually runnable.                                    | Proposed default |
| O-002 | Cron itself is deployment configuration, not in-app scheduling: the README documents the single cron command for Fly/Vercel-style hosts, and the runner is safe to execute concurrently (each unit is idempotent).                                                                          | Proposed default |

Unit-tracking decisions (serialized inventory), confirmed by the owner.

| ID    | Decision                                                                                                                                                                                                                                                                                                                              | Status           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| U-001 | Inventory tracking is hybrid: each variant has a `tracking_mode` (`QUANTITY` by default, `SERIALIZED` for chosen high-value pieces). Serialized variants get one `garment_units` record per physical item with a unique serial, while availability stays a queryable projection. Existing quantity-based stock is not force-migrated. | Confirmed        |
| U-002 | Unit selection is manual: staff pick a unit by dress/serial from a list, with a serial text input that also accepts scanner input if a scanner is ever used. No barcode scanner, label printer or scanning workflow is required in MVP.                                                                                               | Confirmed        |
| U-003 | Unit serials are auto-generated from the SKU plus a zero-padded sequence, with an optional manufacturer code stored per unit; generated serials and non-null manufacturer codes are unique.                                                                                                                                           | Confirmed        |
| U-004 | `product_variants.tracking_mode` defaults to QUANTITY. Switching to SERIALIZED requires no on-hand or reserved stock (start from a clean count); switching back is allowed only when every unit is closed (sold or written off).                                                                                                      | Proposed default |
| U-005 | `garment_units` tracks one row per physical item: variant, current branch, unique serial, optional manufacturer code, and status IN_STOCK, RESERVED, SOLD, IN_TRANSFER or DAMAGED. `inventory.quantity_on_hand`/`quantity_reserved` remain the availability projection and are updated in the same transaction as unit changes.       | Proposed default |
| U-006 | Serial format is `<SKU>-<six-digit sequence>` per variant; manufacturer codes are optional and unique when present.                                                                                                                                                                                                                   | Proposed default |
| U-007 | Reservations, sale items, return items and transfer items link to specific units through join tables, so each unit's full history (received, reserved, sold, returned, transferred, damaged) is traceable.                                                                                                                            | Proposed default |
| U-008 | Unit allocation is concurrency-safe (ordered row locks or SKIP LOCKED), so a unit can never be reserved or sold twice; unit status transitions are guarded and tested.                                                                                                                                                                | Proposed default |

Paid priority reservation decisions (these revise D-017, which deferred them).

| ID     | Decision                                                                                                                                                                                                                                                                                                                | Status    |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| PR-001 | Paid priority reservations are in scope: a fixed KES 200 fee guarantees a fitting slot by allowing one extra fitting beyond the normal capacity. The fee is credited toward a purchase, refunded when the customer cancels at least 24 hours before the appointment, and otherwise non-refundable but still creditable. | Confirmed |
| PR-002 | Priority fees are collected through the existing payment provider abstraction and recorded against the reservation with an idempotent reference; the credited amount is applied at the fitting sale.                                                                                                                    | Confirmed |

## Open questions requiring decisions before relevant implementation

### Product and inventory

1. Are garments quantity-tracked by variant, or should certain high-value/unique garments have individual unit/serial tracking?
2. Can a single style number have variants with different prices and cost prices?
3. What is the stock receiving/purchasing workflow? Is supplier and purchase-order management in MVP?
4. Are returns, exchanges, and refunds supported at launch? Define time limits and stock-restocking rules.
5. How are damaged, missing, or reserved-for-display items represented?

### Reservations

6. Is appointment capacity based on a fixed number of customers per time slot, fitting rooms, or available staff?
7. Can employees override a reservation or manually allocate stock? What audit reason is required?
8. What is the default reservation hold duration and appointment grace period?
9. Does the customer take the reserved garment home only after converting to a sale, or can an item be held after fitting?

### Sales and payments

10. Is an online order considered confirmed only after full payment, or can deposits be used online too?
11. What is the policy for partial payments, due dates, and unpaid balances?
12. Which payment methods are accepted in-store at launch?
13. How are refunds and M-Pesa reversals handled?
14. Should an employee be able to split a POS sale across cash and M-Pesa?

### Loyalty and recommendations

15. Define points earning rate, redemption value, minimum redemption, expiry, and exclusions.
16. Are points awarded on gross amount, net amount after discounts, or only after full settlement?
17. What customer notice/consent and retention period apply to engagement tracking?

### Operations

18. What are the branch opening hours and fitting appointment hours?
19. Which employee roles and branch permissions are needed in practice?
20. Which notification channels are required at launch (SMS, email, WhatsApp manual link)?
21. Which branch model do we adopt once the repo is pushed to GitHub (`main`/`develop`/`feature/*` vs trunk-based)?

## Decision process

Record each answer here with date, rationale, alternatives considered, and affected documents. Update SRS/database/architecture documents together when a decision changes.
