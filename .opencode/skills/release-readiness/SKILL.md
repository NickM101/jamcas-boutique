---

name: Release Readiness
description: Assess whether a change or release is safe to deploy to staging or production.
---

# Release Readiness

1. Read `docs/04-deployment.md` and `AGENTS.md`.
2. Check formatting, lint, typecheck, tests, and production build.
3. Review database migrations for compatibility, locks, data loss, and rollback/forward-fix plan.
4. Verify environment variables and provider credentials are environment-specific.
5. Check payment callback idempotency and inventory transaction safety for affected workflows.
6. Confirm monitoring, logs, and failure handling.
7. Confirm no sensitive data is cached or logged.
8. Produce a release checklist with blockers, risks, and rollback steps.
9. Never deploy to production or run destructive production operations without explicit authorization.
