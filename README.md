# jamcas-boutique

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines Next.js, Hono, TRPC, and more.

## Product documentation

The `docs/` folder is the source of truth for the boutique platform (product scope, requirements, architecture, data model, deployment). It is a **draft baseline**: unresolved assumptions must become recorded decisions in `docs/05-decisions-and-open-questions.md`, not silent implementation choices.

Start here:

| Document                                                                             | Use it for                                                              |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| [`AGENTS.md`](AGENTS.md)                                                             | Project instructions and engineering principles for agents/contributors |
| [`docs/00-project-overview.md`](docs/00-project-overview.md)                         | Product intent, journeys, MVP scope                                     |
| [`docs/01-srs.md`](docs/01-srs.md)                                                   | Functional and non-functional requirements                              |
| [`docs/02-architecture.md`](docs/02-architecture.md)                                 | Modules, actual repo layout, architectural rules                        |
| [`docs/03-database-design.md`](docs/03-database-design.md)                           | Domain model and database invariants                                    |
| [`docs/04-deployment.md`](docs/04-deployment.md)                                     | Deployment topology, environments, operations                           |
| [`docs/05-decisions-and-open-questions.md`](docs/05-decisions-and-open-questions.md) | Decision log and open questions                                         |
| [`docs/06-glossary.md`](docs/06-glossary.md)                                         | Agreed meaning of domain and technical terms                            |

Reusable agent workflows live in `.opencode/skills/` (feature planning, database changes, security review, release readiness).

## Features

- **TypeScript** - For type safety and improved developer experience
- **Next.js** - Full-stack React framework
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **Shared UI package** - shadcn/ui primitives live in `packages/ui`
- **Hono** - Lightweight, performant server framework
- **tRPC** - End-to-end type-safe APIs
- **Bun** - Runtime environment
- **Drizzle** - TypeScript-first ORM
- **PostgreSQL** - Database engine
- **Authentication** - Better-Auth
- **Turborepo** - Optimized monorepo build system
- **Biome** - Linting and formatting

## Getting Started

First, install the dependencies:

```bash
bun install
```

## Database Setup

This project uses PostgreSQL with Drizzle ORM. Development runs against a project-local Postgres cluster so the Neon free tier is kept for deployment.

1. Start the local database (data lives in `.devdb/`, port 5433):

```bash
bun run db:local:start
```

2. Point `apps/server/.env` (and `packages/db/.env`) at it:

```bash
DATABASE_URL=postgresql://<your-user>@localhost:5433/jamcas_boutique
```

3. Apply the schema to your database:

```bash
bun run db:migrate
```

4. Load the deterministic development catalogue and inventory:

```bash
bun run db:seed
```

Then, run the development server:

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser to see the web application.
The API is running at [http://localhost:3000](http://localhost:3000).

## UI Customization

React web apps in this stack share shadcn/ui primitives through `packages/ui`.

- Change design tokens and global styles in `packages/ui/src/styles/globals.css`
- Update shared primitives in `packages/ui/src/components/*`
- Adjust shadcn aliases or style config in `packages/ui/components.json` and `apps/web/components.json`

### Add more shared components

Run this from the project root to add more primitives to the shared UI package:

```bash
npx shadcn@latest add accordion dialog popover sheet table -c packages/ui
```

Import shared components like this:

```tsx
import { Button } from "@jamcas-boutique/ui/components/button";
```

### Add app-specific blocks

If you want to add app-specific blocks instead of shared primitives, run the shadcn CLI from `apps/web`.

## Environment Configuration

Each app owns its environment schema in `.env.schema`. Varlock generates `src/env.ts` during installation; run `bun run env:generate` after changing a schema. Commit schemas, and keep secrets in ignored env files or your deployment platform.

Import the generated `ENV` accessor in application code. Shared database and auth packages receive configuration or initialized clients from the application. See [Varlock's monorepo guide](https://varlock.dev/guides/monorepos/).

Bun's automatic env loading is disabled in `bunfig.toml`; the framework integration or server bootstrap loads Varlock. Node deployments must include Varlock and its dependencies alongside the app schema.

Run standalone Node/Bun tools that use Varlock from the owning app directory so they load that app's schema and env files. `env:generate` only generates TypeScript files; it does not initialize environment values in a subsequent command.

## Deployment

Topology: **web on Vercel**, **API on Fly.io**, **database on Neon**, **images on Cloudinary**. See [`docs/04-deployment.md`](docs/04-deployment.md) for the full runbook.

### API (Fly.io)

`fly.toml` + `Dockerfile` at the repository root build and run the Hono API on Fly (Bun, one `shared-cpu-1x` machine in `jnb`).

```bash
fly apps create jamcas-boutique-api   # once; update the name in fly.toml if taken
fly secrets set DATABASE_URL=... BETTER_AUTH_SECRET=... BETTER_AUTH_URL=https://jamcas-boutique-api.fly.dev CORS_ORIGIN=https://<web-app>.vercel.app
bun run deploy:api                   # fly deploy
```

### Web (Vercel Services)

- Target: web
- Config: `vercel.json`
- Link the project first: bun run deploy:setup
- Local Vercel dev: bun run dev:vercel
- Sync preview env: bun run env:preview
- Sync production env: bun run env:production
- Dry-run check (no upload): bun run deploy:check
- Preview deploy: bun run deploy
- Production deploy: bun run deploy:prod
  Vercel Services share project environment variables, but deploys do not upload local `.env` files automatically. Link the project with `vercel link`, then run the env sync command before your first deploy (otherwise the deployment starts with no env vars), or pass one-off envs with `vercel deploy -e KEY=value`.
  Pass Vercel CLI flags to the env sync command directly, for example: `bun run env:production --scope your-team`.
  Next.js builds on Vercel freeze the env into the bundle, encrypted with `_VARLOCK_ENV_KEY`. The env sync command sets a fresh key for that environment, so run it before deploying.

For more details, see the guide on [Deploying to Vercel](https://www.better-t-stack.dev/docs/guides/vercel).

### Scheduled jobs

All recurring maintenance runs through one idempotent runner (O-001, O-002):
reservation expiry, online sale expiry, appointment reminders, notification
dispatch, engagement event cleanup and notification cleanup.

```bash
bun run jobs:run
```

A single cron entry is enough:

```cron
*/15 * * * * cd /srv/jamcas-boutique && bun run jobs:run >> /var/log/jamcas-jobs.log 2>&1
```

The runner needs `DATABASE_URL` and, for external email delivery,
`RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` (without the key it uses the
console provider; the in-app inbox is always persisted). Concurrent runs are
safe: expiry locks rows, reminders and notifications dedupe on unique keys, and
the dispatcher claims rows with `SKIP LOCKED`.

## Testing

- `bun run test` runs every package suite through Turborepo: unit/component tests
  (Vitest + Testing Library in `apps/web`), database constraint tests, API
  authorization and transaction tests, and media tests. The database-backed
  suites need a reachable PostgreSQL URL with migrations applied and run
  serialized because they truncate tables. Set `TEST_DATABASE_URL` to keep them
  off your seeded development database (recommended; they fall back to
  `DATABASE_URL`). Prepare it once with
  `DATABASE_URL=<test-url> bun run --cwd packages/db db:migrate`.
- `bun run test:e2e` runs Playwright against the real stack (API on 3000, web on
  3001). Install browsers once with `bunx playwright install chromium`, apply
  migrations, and seed the database first.
- CI starts a PostgreSQL service, applies migrations, then runs lint, typecheck,
  tests, `db:check` and the build.

## Current Slice

The catalogue + inventory slice is implemented end to end:

- Storefront catalogue at `/`, `/products/[styleNumber]`, `/occasions`.
- Staff inventory and transfers at `/staff/inventory` and `/staff/transfers`,
  guarded by Better Auth sessions and `user_roles` (OWNER, MANAGER, SALES,
  INVENTORY; non-owner roles are branch-scoped).
- Public catalogue reads and branch-scoped staff mutations over tRPC, backed by
  transactional inventory and transfer services.

## Git Hooks and Formatting

- Run checks: `bun run check`
- Lint only: `bun run lint`
- Tests: `bun run test`
- Install git hooks: `bun run hooks:install` (pre-commit runs Biome, the typecheck, and gitleaks secret scanning)

## Project Structure

```
jamcas-boutique/
├── apps/
│   ├── web/         # Frontend application (Next.js)
│   └── server/      # Backend API (Hono, TRPC)
├── packages/
│   ├── ui/          # Shared shadcn/ui components and styles
│   ├── api/         # API layer / business logic
│   ├── auth/        # Authentication configuration & logic
│   └── db/          # Database schema & queries
```

## Available Scripts

- `bun run dev`: Start all applications in development mode
- `bun run build`: Build all applications
- `bun run dev:web`: Start only the web application
- `bun run dev:server`: Start only the server
- `bun run check-types`: Check TypeScript types across all apps
- `bun run db:push`: Push schema changes to database
- `bun run db:generate`: Generate database client/types
- `bun run db:migrate`: Run database migrations
- `bun run db:seed`: Load deterministic development catalogue and inventory data (from `packages/db`)
- `bun run db:check`: Fail if the Drizzle schema has changes without a committed migration
- `bun run jobs:run`: Run the scheduled maintenance jobs once (expiry, reminders, notification dispatch and cleanups)
- `bun run test`: Run all package test suites
- `bun run test:e2e`: Run the Playwright end-to-end suite
- `bun run db:studio`: Open database studio UI
- `bun run check`: Run Biome formatting and linting
- `bun run deploy:setup`: Link this repo to a Vercel project (first-time setup)
- `bun run dev:vercel`: Run the Vercel Services dev environment locally
- `bun run env:preview`: Sync local env files to the Vercel preview environment
- `bun run env:production`: Sync local env files to the Vercel production environment
- `bun run deploy`: Create a Vercel preview deployment
- `bun run deploy:prod`: Deploy to Vercel production
- `bun run deploy:check`: Dry-run a deploy to preview framework detection and included files without uploading

## Better Auth Schema Generation

After changing auth plugins or schema options, run `bun run auth:generate` from the project root. The script runs the Better Auth CLI through `varlock run` from the owning app directory, loading the auth instance from `src/services.ts`. Review the schema changes, then use your ORM's migration workflow to apply them.
