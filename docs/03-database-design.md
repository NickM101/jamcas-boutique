# Database Design Baseline

**Status:** Conceptual model; not an executable schema  
**Database:** PostgreSQL  
**ORM:** Drizzle ORM

This document defines the initial domain model. It is not yet a final migration or Drizzle schema. Resolve open questions before implementing constraints and workflows.

## 1. Conventions

- UUID primary keys.
- `timestamptz` for instants; store appointment local date/time with an explicit business timezone policy.
- `numeric(12,2)` or integer minor units for money; never floating point.
- Explicit status enums or constrained text values.
- `created_at` and `updated_at` where appropriate.
- Foreign keys and unique/check constraints for critical invariants.
- Use soft deactivation for catalogue entities referenced by historical sales.

## 2. Identity and branches

- `users`
- Authentication provider tables required by the selected auth library
- `roles`
- `permissions` (if fine-grained permission model is selected)
- `user_roles`
- `branches`
- `employee_branches`

Use role-based access plus branch-scoped authorization. Decide whether roles are global or assigned per branch; recommended: role assignment includes scope/branch where relevant.

## 3. Catalogue

- `categories` (hierarchical via nullable `parent_id`)
- `occasions`
- `products` (`style_number` unique, name, description, category, active state)
- `product_variants` (product FK, unique SKU, size, colour, optional price override, optional cost)
- `product_images` (product FK, Cloudinary public ID, secure URL, alt text, ordering, primary flag)
- `product_occasions` (many-to-many)

Style number is the design identifier. SKU identifies a specific sellable variant such as a particular size/colour combination. Do not assume every product has every size/colour combination.

## 4. Inventory

- `inventory` (unique variant + branch; quantity_on_hand; quantity_reserved or equivalent allocation projection; reorder level)
- `stock_movements` (variant, branch, signed quantity, movement type, reference, actor, timestamp)
- `stock_transfers`
- `stock_transfer_items`
- Optional `stock_transfer_receipts` if partial receiving is required.

Important: decide whether `quantity_reserved` is a maintained projection or derive availability from an allocation ledger. If maintained, update it only within the same transaction as reservation allocation/release. Add non-negative constraints and concurrency controls.

## 5. Customers

- `customer_profiles`
- `customer_measurement_profiles` (allow multiple dated profiles if measurement history is needed; include unit and notes)
- `customer_addresses` only when delivery is introduced.
- `customer_favourites`

Measurements are optional and must have restricted access and a retention policy.

## 6. Appointments and reservations

- `appointments` (customer, branch, start/end, status)
- `reservations` (reference, appointment, customer, status, expiry)
- `reservation_items` (variant, quantity, status)
- Recommended: `reservation_allocations` linking reservation item to branch inventory/physical stock allocation.
- `reservation_status_history`

A single appointment may include multiple reservation items. The system must prevent oversubscription of both stock and fitting capacity. If the same variant has multiple identical units, quantity-based allocation is acceptable; if individual garments need tracking, introduce serialized inventory units.

## 7. Sales, POS, and payments

Prefer a unified `sales` aggregate with a `channel` such as `ONLINE` or `POS`, plus branch and customer references. The term `orders` may be used as a user-facing concept, but avoid duplicating order and POS sale logic.

- `sales`
- `sale_items` (variant, quantity, unit price snapshot, discount snapshot, line total)
- `sale_status_history`
- `payments` (method, amount, status, provider reference, idempotency key)
- `payment_events` (provider callback/event payload metadata, dedupe key, processing state)
- `discount_approvals` or equivalent approval fields/history
- `returns` and `refunds` should be designed before launch if the business will accept them.

A sale may have multiple payment records. Maintain a clear invariant for `amount_paid` and `balance_due`; decide whether these are calculated or stored projections. Prevent overpayment unless explicitly supported.

## 8. Loyalty

- `loyalty_accounts`
- `loyalty_transactions` (append-only ledger; earn, redeem, expire, adjust, reverse)
- `loyalty_rules` (earning and redemption policy, effective dates)
- Optional `loyalty_redemptions` if redemption workflow needs separate approval/state.

Never edit/delete a posted loyalty transaction to reverse it. Create a compensating transaction. Enforce idempotency per qualifying sale.

## 9. Engagement and recommendations

- `customer_events` (nullable user/customer, anonymous session ID, event type, entity references, timestamp, consent/notice context where applicable)
- `recommendation_runs` (algorithm version, generated timestamp)
- `product_recommendations` (customer, product, score/reason, expiry)

Avoid storing excessive raw browsing data. Define retention, anonymisation, and customer controls. Recommendations must not use sensitive personal characteristics.

## 10. Cross-cutting

- `notifications`
- `audit_logs`
- `idempotency_keys` if not embedded in domain tables.

## 11. Critical constraints and indexes

- Unique `products.style_number`.
- Unique `product_variants.sku`.
- Unique `inventory(variant_id, branch_id)`.
- Non-negative stock and quantity constraints.
- Index product search/filter fields and active catalogue records.
- Index reservation branch/date/status and expiry.
- Unique reservation reference and sale reference.
- Unique provider transaction references where provider guarantees uniqueness.
- Unique idempotency keys in their defined scope.
- Index stock movement by variant, branch, and timestamp.
- Index customer events by customer/session and timestamp, with retention strategy.

## 12. Transactions that must be atomic

1. Reservation creation and stock allocation.
2. Reservation cancellation/expiry and allocation release.
3. POS sale completion and stock deduction.
4. Online sale confirmation and stock deduction.
5. Stock transfer dispatch and receipt.
6. Payment callback reconciliation.
7. Loyalty award/redemption posting.

## 13. Open schema questions

See `docs/05-decisions-and-open-questions.md`. Do not generate production migrations until the inventory allocation model, appointment capacity, sale lifecycle, returns, and payment lifecycle are specified.
