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

## Proposed decisions (pending owner confirmation)

These defaults unblock the catalogue + inventory slice. They are recorded so dependent
work can proceed; confirm or reverse each one before the affected migration ships.

| ID    | Decision                                                                                                                                                                                                                                      | Status   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| P-001 | Money is stored as integer minor units (KES cents) in Postgres and formatted only at the UI edge. No floating-point arithmetic.                                                                                                               | Proposed |
| P-002 | MVP inventory is quantity-tracked per variant + branch (`inventory.quantity_on_hand`, `quantity_reserved`). Serialized garment tracking is deferred. `quantity_reserved` is a projection updated only inside allocation/release transactions. | Proposed |
| P-003 | Products carry a base price; variants may override it and may carry an optional cost. Style number stays on the product, SKU on the variant.                                                                                                  | Proposed |
| P-004 | No supplier or purchase-order management in MVP. Stock enters through audited `stock_movements` of type `RECEIPT` with an external reference.                                                                                                 | Proposed |
| P-005 | Returns, exchanges and refunds are deferred until the return rules are defined; no return tables in this slice.                                                                                                                               | Proposed |
| P-006 | Damaged, missing and display stock are represented as audited `ADJUSTMENT` movements with a reason code; display holds use reserved quantity.                                                                                                 | Proposed |
| P-007 | MVP authorization uses Better Auth users plus `user_roles` (role enum `OWNER`/`MANAGER`/`SALES`/`INVENTORY`, optional branch scope; `NULL` branch scope means all branches). No fine-grained permissions table yet.                           | Proposed |
| P-008 | Stock transfers use single receipt in MVP (no partial receiving). Destination stock increases only when receipt is confirmed.                                                                                                                 | Proposed |
| P-009 | Test stack: `bun test` for packages, Vitest + Testing Library for React components, Playwright for end-to-end flows.                                                                                                                          | Proposed |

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
