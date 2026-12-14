# Deployment and Operations Baseline

**Status:** Agreed topology: Vercel (web), Fly.io (API), Neon (database), Cloudinary (images)

## 1. Current deployment topology (what exists today)

| Piece                                   | Target                                                  | State                                    |
| --------------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| Web app (`apps/web`, Next.js)           | Vercel, via Vercel Services in `vercel.json`            | Configured                               |
| API server (`apps/server`, Hono on Bun) | Fly.io (`fly.toml`, `Dockerfile`)                       | Configured; deploy pending               |
| PostgreSQL                              | Neon                                                    | Selected; connection via `DATABASE_URL`  |
| Auth                                    | Better Auth, served by the Hono server at `/api/auth/*` | Implemented                              |
| API                                     | tRPC served by the Hono server at `/trpc/*`             | Implemented                              |
| Images                                  | Cloudinary                                              | Selected, not implemented                |
| Payments                                | Paystack (M-Pesa, cards)                                | Not implemented                          |
| DNS / bot protection                    | Cloudflare (DNS/DNSSEC, Turnstile)                      | Not configured                           |
| Scheduled tasks                         | Vercel Cron                                             | Not configured                           |
| Source / CI                             | GitHub                                                  | Repo initialized; no remote workflow yet |

`vercel.json` declares a single Vercel service, `web`, rooted at `apps/web` with the Next.js framework, and rewrites all traffic to it. `bunVersion` is `1.x`.

The web app calls the API through `NEXT_PUBLIC_SERVER_URL` for tRPC and Better Auth, so the Fly API must be running (or the web app shows a broken app: failed health check, no login).

## 2. How everything is deployed

Decided topology (free tiers, low traffic):

- **Web:** Vercel (Hobby), Next.js service from `apps/web`.
- **API:** Fly.io, Hono on Bun, built from the repository root `Dockerfile` and deployed with `fly deploy` (config in `fly.toml`). One `shared-cpu-1x`/256MB machine kept running in the `jnb` (Johannesburg) region; it fits inside the Fly free plan's monthly allowance. Fly builds the image on its remote builders, so Docker is not needed locally (only to test the image on your machine).
- **Database:** Neon (serverless driver over HTTP, so it works from Fly, Vercel, or local).
- **Images:** Cloudinary (signed uploads, `public_id` + `secure_url` stored in the database).
- **DNS:** Cloudflare.

Rationale: the web app is static/SSR pages that Vercel serves well for free; the API is a long-running server that must not cold-start for logins or future payment callbacks, so it runs on Fly. This also keeps the split-origin setup the code already assumes (`NEXT_PUBLIC_SERVER_URL`, CORS, `SameSite=None; Secure` cookies).

### First API deploy

```bash
fly auth signup        # or: fly auth login
fly apps create jamcas-boutique-api   # change the name in fly.toml if taken
fly secrets set \
  DATABASE_URL='postgres://...' \
  BETTER_AUTH_SECRET='<32+ random chars>' \
  BETTER_AUTH_URL='https://jamcas-boutique-api.fly.dev' \
  CORS_ORIGIN='https://<your-web-app>.vercel.app'
fly deploy            # from the repository root, or: bun run deploy:api
```

### First web deploy

```bash
# apps/web/.env must contain NEXT_PUBLIC_SERVER_URL=https://jamcas-boutique-api.fly.dev
bun run deploy:setup   # vercel link (once)
bun run env:preview   # or env:production
bun run deploy        # or deploy:prod
```

### Database migrations

Run from a trusted machine against Neon: `bun run db:generate`, then `bun run db:migrate`.

Caveat: Vercel's Hobby plan is officially for non-commercial use. If that becomes a problem, the Next.js app can be moved to Fly or the VPS later without changing the API.

## 3. Environments

- Local development: project-local PostgreSQL cluster (`bun run db:local:start`, port 5433, data in `.devdb/`), so day-to-day work does not consume the Neon free-tier quotas. The API uses Bun's SQL driver, which works with both the local cluster and Neon.
- Staging: separate Vercel deployment and a separate Neon branch/database.
- Production: production Vercel deployment and production Neon database.

Never point staging or local development at production data. Use separate provider credentials and secrets per environment. Neon branching is the preferred way to isolate environments.

## 4. Environment configuration (Varlock)

- Each app owns an `.env.schema` (`apps/web`, `apps/server`, `packages/db`); generated `src/env.ts` is produced by `bun run env:generate` (`postinstall` runs it too).
- `.env` files are git-ignored and excluded from deployments by `.vercelignore` / `.dockerignore`. Provider env vars are the deployed source of truth.
- Web: `bun run env:preview` / `bun run env:production` sync `apps/web/.env` to Vercel via `scripts/sync-vercel-env.ts`, which also sets `_VARLOCK_ENV_KEY` (Varlock freezes env into Next.js builds on Vercel).
- API: set secrets on Fly with `fly secrets set KEY=value` (or `fly secrets import < file`). `apps/server/.env.schema` requires explicit `BETTER_AUTH_URL` (the Fly app URL) and `CORS_ORIGIN` (the web app origin); there is no Vercel-derived default anymore.
- Required keys today: server `DATABASE_URL`, `BETTER_AUTH_SECRET` (32+ chars), `BETTER_AUTH_URL`, `CORS_ORIGIN`; web `NEXT_PUBLIC_SERVER_URL`. Optional server keys for Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.

## 5. Database migrations

- `bun run db:generate` creates Drizzle migrations in `packages/db/src/migrations`.
- `bun run db:migrate` applies them; `bun run db:push` is for local prototyping only.
- `bun run db:check` fails when the schema changed without a committed migration (also runs in CI).
- Every documented invariant must land as a database constraint (unique, FK, check, not null) or index in the same migration as its table; helpers live in `packages/db/src/schema/columns.ts`.
- Run migrations as a reviewed deployment step with a backward-compatible plan; never destructive migrations automatically in production.

## 6. Git workflow

Current state: single `master` branch with no commits yet. Proposed model once the repo is pushed to GitHub:

- `feature/*`: focused work and preview deployments.
- `develop`: staging integration.
- `main`: production-ready releases.

Require pull-request checks before merging. Protect the release branch; production deployment should follow an approved merge/release process.

### Branch protection (requires the GitHub remote)

Once the repository is pushed, protect the default branch and require CI:

```bash
gh api -X PUT "repos/{owner}/{repo}/branches/main/protection" \
  -f required_status_checks[strict]=true \
  -f 'required_status_checks[contexts][]=checks' \
  -F enforce_admins=true \
  -F required_pull_request_reviews[required_approving_review_count]=0 \
  -F restrictions=null
```

(A single-person project can skip required reviews but should keep the required CI check and no force-pushes.)

### Parallel work with git worktrees

Worktrees let several branches be checked out at once without stashing. OpenCode can create and manage them (`worktree_create` / `worktree_list` / `worktree_remove`), and plain git works too:

```bash
git worktree add ../jamcas-boutique-feature feature/catalogue
git worktree list
git worktree remove ../jamcas-boutique-feature
```

Each worktree needs its own `bun install` and `.env` files; the local Postgres cluster can be shared or run per worktree (different ports).

## 7. CI checks

- Formatting and lint (`bun run lint`).
- Type checking (`bun run check-types`).
- Unit and integration tests (`bun run test`).
- Migration validation (`bun run db:check`).
- Production build (`bun run build`).
- Secret scanning on commits (`gitleaks` pre-commit hook; enable GitHub push protection too).

Do not automatically run destructive migrations in production. Use reviewed, backward-compatible migration steps.

## 8. DNS and Cloudflare

Register the business domain, then configure Cloudflare nameservers. Initially use DNS-only records for Vercel unless a tested requirement justifies proxying. Configure DNSSEC after nameserver setup and verify domain/SSL configuration with Vercel. Use Turnstile on selected public forms; verify tokens server-side.

## 9. Cloudinary

- Media storage is behind the `MediaStorage` interface in `packages/media`.
- Development and tests use the local disk driver (`.devmedia/`, served by the API at `/media/:name`); no cloud account is needed locally.
- Deployed environments use the Cloudinary driver; if the `CLOUDINARY_*` env vars are missing in production the API refuses to start.
- Use signed uploads generated server-side.
- Keep API secrets server-side.
- Store `public_id` and `secure_url` in the database.
- Use transformations and responsive delivery.
- Avoid deleting assets still referenced by products or historical records.
- Validate upload type, size, and ownership.

## 10. Scheduled tasks

Vercel Cron may handle reservation expiry and periodic reconciliation initially. Scheduled endpoints must authenticate requests and be idempotent. For workloads requiring durable queues, retries, or high-volume asynchronous processing, evaluate a managed queue later.

## 11. Backups and recovery

- Enable Neon backup/PITR capabilities appropriate to the selected plan.
- Define a recovery point objective (RPO) and recovery time objective (RTO) before launch.
- Test restoration, not just backup creation.
- Export/retain migration history and operational runbooks.
- Document who can access production credentials.

## 12. Security and operations

- HTTPS only.
- Secrets stored in provider environment variables/secret stores.
- Restrict production access.
- Rate-limit authentication and sensitive endpoints.
- Verify M-Pesa callbacks and make processing idempotent.
- Monitor application errors, uptime, database health, scheduled job failures, and payment reconciliation.
- Keep customer, payment, checkout, and live inventory data out of public PWA caches.

## 13. Availability

The business can tolerate occasional short maintenance windows. Still, deploy safely: backward-compatible migrations, health checks, rollback strategy, and clear maintenance communication where needed.
