---

name: Security Review
description: Review boutique PWA changes for authentication, authorization, branch isolation, privacy, payment security, uploads, and abuse risks.
---

# Security Review

Review the change for:

- Authentication and session handling.
- Server-side authorization and role/branch scope.
- IDOR and privilege escalation.
- Input validation and output exposure.
- Rate limiting and bot protection.
- Secret leakage and unsafe logging.
- Cloudinary signed upload validation and asset ownership.
- M-Pesa callback verification, replay handling, and idempotency.
- Customer measurements and engagement-data minimisation.
- PWA/service-worker cache leakage.
- CSRF/CORS/cookie configuration where relevant.
- Auditability of sensitive actions.

Report findings by severity with concrete exploit scenario, impact, and remediation. Do not claim security certification.
