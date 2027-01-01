# Software Requirements Specification (SRS)

**Version:** 1.0 baseline  
**Status:** Draft for implementation planning  
**Last updated:** 2026-12-13

## 1. Purpose

Specify the functional and non-functional requirements for a mobile-first boutique PWA supporting online purchases, fitting reservations, and daily operations across two physical branches.

## 2. Users and roles

- **Customer:** browse, search, favourite, reserve, purchase, view orders, maintain optional measurements, and use loyalty features.
- **Sales employee:** manage customer interactions, reservations, and POS sales within assigned permissions.
- **Inventory employee:** receive, adjust, and transfer stock within assigned permissions.
- **Manager:** oversee branch operations and authorised staff activities.
- **Owner:** full business oversight across branches, users, configuration, reporting, and audit records.

Authorization must be enforced server-side. Branch scope must be explicit. A staff member must not gain cross-branch access merely by changing a client-side identifier.

## 3. Functional requirements

### FR-01 Catalogue

The system shall manage products with a unique style number, descriptive information, category, images, active status, and occasion associations.

### FR-02 Variants

A product shall have one or more sellable variants. A variant represents a specific combination such as size and colour and has a unique SKU. Variant-level price overrides may be supported. Style number identifies the design; SKU identifies the sellable variant.

### FR-03 Discovery

Customers shall browse by occasion and category, search products, and filter by available attributes. Product pages shall show images, price, style number, available sizes/colours, and fit/measurement guidance.

### FR-04 Branch inventory

Inventory shall be tracked by variant and branch. The system shall distinguish physical on-hand stock, allocated/reserved stock, and available-to-sell stock. Inventory changes shall be auditable.

### FR-05 Stock transfers

Authorised staff shall initiate, dispatch, receive, and cancel stock transfers. A transfer shall not increase destination available stock until receipt is confirmed. Transfer state changes shall be auditable.

### FR-06 Customer profiles and measurements

Customers may register and maintain optional measurement profiles. Measurements shall include units and update timestamps. Access shall be restricted. Browsing must not require registration.

### FR-07 Reservations and appointments

Customers shall select one or more variants, a branch, and an available fitting date/time. The system shall check stock and appointment capacity, create a reference, allocate stock atomically, and notify relevant staff. Reservations are free in the initial release. Reservation duration, appointment duration, fitting capacity, and grace period shall be configurable.

### FR-08 Reservation lifecycle

Support at least pending (if confirmation workflow is enabled), confirmed, ready, completed, cancelled, expired, and no-show states. Cancellation, expiry, and completion shall release or consume allocations according to explicit business rules. A customer may not reserve unavailable stock.

### FR-09 Online sales

Customers shall create a cart, check out, and pay using supported payment methods; orders are collected at the boutique. Delivery management is outside MVP scope. Prices and discounts shall be snapshotted on sale items.

### FR-10 POS / walk-in sales

Authorised employees shall create in-store sales at a branch, select variants and quantities, record payment methods, complete the sale, and trigger the same inventory and loyalty rules used by online sales. POS must support cash and M-Pesa recording.

### FR-11 Payments and balances

A sale may have multiple payment records and support deposits/partial payments where enabled. The system shall calculate paid and outstanding balances, reject invalid overpayments unless explicitly configured, and reconcile provider callbacks. Payment processing must be idempotent.

### FR-12 Loyalty

Customers shall have a loyalty account and transaction ledger. Points shall be awarded only for qualifying completed/paid sales according to configurable rules. Points may be redeemed on subsequent purchases. Reversals/refunds shall create compensating ledger entries rather than deleting history. Duplicate awards must be prevented.

### FR-13 Engagement and recommendations

With appropriate notice and controls, the system may record events such as product views, favourites, searches, occasion/category views, purchases, and reservations. MVP recommendations shall be rule-based, explainable, and based on available engagement and purchase signals. Do not infer sensitive attributes.

### FR-14 Administration

Authorised staff shall manage products, variants, images, categories, occasions, inventory, transfers, reservations, sales, customers, and relevant reports.

### FR-15 Discounts

Employees may apply discounts within owner-configured limits. Discounts exceeding the employee's limit require approval. Every discount must record actor, amount, reason, and approver where applicable.

### FR-16 Audit and notifications

Important administrative, inventory, reservation, payment, and loyalty actions shall be auditable. Customers and staff shall receive relevant confirmations and reminders through configured channels.

## 4. Non-functional requirements

- **Usability:** mobile-first, clear navigation, readable typography, large touch targets, accessible forms.
- **Performance:** optimise images and minimise payloads for mobile networks.
- **Security:** HTTPS, secure authentication, server-side authorization, rate limiting, secret management, and least privilege.
- **Reliability:** transactional inventory and financial operations; idempotent external callbacks.
- **Maintainability:** modular monolith, typed contracts, automated tests, documented migrations.
- **Scalability:** support additional branches without redesigning core entities.
- **Privacy:** minimise personal data, restrict measurement access, define retention and consent/notice for engagement tracking.
- **PWA:** installability and safe offline fallback. Offline mode must not claim live stock availability or complete payments.

## 5. Business rules

1. Style number identifies a product design; SKU identifies a sellable variant.
2. SKU is unique.
3. Inventory is branch-specific.
4. Online and POS sales use the same inventory service.
5. Stock cannot be sold or reserved beyond available quantity.
6. Reservation allocation must be atomic and concurrency-safe.
7. Stock transfers are traceable and increase destination stock only on receipt.
8. Historical sale item prices and discount details are immutable snapshots.
9. Payment callbacks and loyalty awards are idempotent.
10. Loyalty points are awarded only for qualifying sales and redeemed on subsequent purchases.
11. Employee permissions are role- and branch-scoped.
12. Customer measurements are optional and access-controlled.

## 6. MVP exclusions

Delivery management, paid priority reservations, native mobile apps, advanced ML recommendations, and automated marketing campaigns.

## 7. Acceptance criteria (high-level)

- A customer can find a product by occasion and inspect its variants.
- A customer can reserve available items at a selected branch and receive a reference.
- Concurrent reservation attempts cannot allocate the same remaining unit twice.
- A POS sale reduces the same branch stock reflected in online availability.
- A transfer changes destination stock only after receipt.
- A sale can accept multiple payments and show the correct balance.
- Retried payment callbacks do not duplicate payments or loyalty points.
- Employees cannot perform actions outside their role/branch permissions.
- PWA offline fallback does not expose sensitive data or present stale inventory as authoritative.
