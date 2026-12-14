---

name: Database Change
description: Design and review PostgreSQL and Drizzle schema changes, migrations, constraints, and transactional workflows for this boutique platform.
---

# Database Change

1. Read `docs/03-database-design.md` and the decision log.
2. Identify entities, cardinality, ownership, deletion policy, and branch scope.
3. Define database-enforced invariants: unique keys, foreign keys, check constraints, and indexes.
4. Consider concurrent requests and transaction boundaries, especially inventory, reservations, sales, transfers, payments, and loyalty.
5. Prefer additive, reversible migrations. Explain any destructive or data-rewriting migration.
6. Preserve historical financial and audit records.
7. Add tests for constraints and concurrent/duplicate operations where feasible.
8. Update database documentation and decision log when the model changes.
9. Do not claim a migration is safe without explaining its rollback and production deployment strategy.
