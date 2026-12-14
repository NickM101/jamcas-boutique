import { defineConfig, devices } from "@playwright/test";

// E2E config lives at the repo root: tests are in ./e2e, the API runs on
// port 3000 and the web app on port 3001.
//
// Projects:
// - setup: creates the staff/customer auth state once per run
//   (e2e/.auth/*.json, gitignored).
// - chromium: public storefront specs, independent of auth.
// - staff: authenticated staff specs, depends on setup and reuses the saved
//   staff storageState. staff-auth.spec.ts overrides it per describe block for
//   the unauthenticated and non-staff cases.
// - reservations: the two-actor reservation lifecycle spec. It depends on
//   setup because it needs both saved sessions; the spec itself switches
//   between the customer storageState and a second staff browser context.
// - customer: the online checkout / order history specs. They need the saved
//   customer session, so they depend on setup and reuse customer.json.
// - loyalty: the POS earning/redemption and customer loyalty account specs.
//   They act as the same customer, so they run after the customer project.
// - measurements: the measurements, consent and recommendation specs. They
//   share the customer account and the consent spec mutates its events, so
//   they run after every project that signs in as that customer.
// - admin: the administration specs. They mutate shared state (branch
//   settings, the customer's role assignments and the audit trail), so they
//   run after every project that signs in as the customer.
// - returns: the return request/processing specs. They sign in as the
//   customer and open a staff context, complete sales and refunds on the
//   shared customer account, so they run after admin and before
//   notifications.
// - units: the serialized unit lifecycle spec (receipt, POS sale, return,
//   transfer). It signs in as staff, works on a fresh per-run product and
//   runs serially because each step consumes the previous step's unit/sale.
// - priority: the paid priority fitting specs. They book and pay as the
//   customer, open staff contexts to inspect and convert the fee, and hold
//   reservation stock, so they run after every project that shares those
//   resources and before notifications.
// - notifications: the inbox/bell specs. They act as the same customer as the
//   reservation, checkout and loyalty projects, so they run after all of them
//   (and after admin, which mutates the customer's roles and branch settings)
//   to keep unread-count deltas deterministic.
// - pwa: installability and offline fallback. The web server runs with
//   NEXT_PUBLIC_ENABLE_SW=1 so the service worker registers in development.
//   The project runs without parallelism because service worker caches are
//   per context and installation is order-sensitive.
export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: "html",
	expect: { timeout: 15_000 },
	use: {
		baseURL: "http://localhost:3001",
		trace: "on-first-retry",
	},
	projects: [
		{
			name: "setup",
			testMatch: "**/staff.setup.ts",
		},
		{
			name: "chromium",
			testIgnore: [
				"**/staff-*.spec.ts",
				"**/reservation-lifecycle.spec.ts",
				"**/online-checkout.spec.ts",
				"**/loyalty.spec.ts",
				"**/measurements-recs.spec.ts",
				"**/admin.spec.ts",
				"**/returns.spec.ts",
				"**/units.spec.ts",
				"**/priority-reservations.spec.ts",
				"**/notifications.spec.ts",
				"**/pwa.spec.ts",
			],
			use: { ...devices["Desktop Chrome"] },
		},
		{
			name: "staff",
			testMatch: "**/staff-*.spec.ts",
			dependencies: ["setup"],
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/staff.json",
			},
		},
		{
			name: "reservations",
			testMatch: "**/reservation-lifecycle.spec.ts",
			dependencies: ["setup"],
			use: { ...devices["Desktop Chrome"] },
		},
		{
			name: "customer",
			testMatch: "**/online-checkout.spec.ts",
			dependencies: ["setup"],
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/customer.json",
			},
		},
		{
			// Runs after the customer project: both act as the same customer
			// account, and online checkout also awards points for it. Waiting
			// keeps the loyalty balance-delta assertions deterministic.
			name: "loyalty",
			testMatch: "**/loyalty.spec.ts",
			dependencies: ["setup", "customer"],
			use: { ...devices["Desktop Chrome"] },
		},
		{
			// Also waits for the reservation project: it browses products and
			// books as the same customer, and the consent spec deletes that
			// profile's events on opt-out.
			name: "measurements",
			testMatch: "**/measurements-recs.spec.ts",
			dependencies: ["setup", "reservations", "customer", "loyalty"],
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/customer.json",
			},
		},
		{
			// Runs last: the specs grant and revoke the customer's staff role
			// and edit branch settings while other projects may still be using
			// that account or those settings.
			name: "admin",
			testMatch: "**/admin.spec.ts",
			dependencies: ["setup", "measurements"],
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/staff.json",
			},
		},
		{
			// Returns/refunds lifecycle. It signs in as the customer (return
			// requests) and opens a second staff browser context (processing),
			// and it completes sales/refunds on the shared customer account, so
			// it runs after admin (which mutates that account's roles and branch
			// settings) and before notifications (which asserts unread deltas).
			name: "returns",
			testMatch: "**/returns.spec.ts",
			dependencies: ["setup", "customer", "admin"],
			fullyParallel: false,
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/customer.json",
			},
		},
		{
			// Serialized garment lifecycle: admin receipt -> POS sale -> return
			// -> transfer. It signs in as staff only and works on a fresh
			// product per run, but each test consumes the previous one's sale
			// and unit, so the file runs serially.
			name: "units",
			testMatch: "**/units.spec.ts",
			dependencies: ["setup"],
			fullyParallel: false,
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/staff.json",
			},
		},
		{
			// Paid priority reservations (PR-001/PR-002). It signs in as the
			// customer and also opens staff contexts, and it books/cancels
			// reservation stock, so it runs after every project that shares
			// those sessions and resources. Serial mode inside the spec keeps
			// the book/pay/cancel/convert steps ordered.
			name: "priority",
			testMatch: "**/priority-reservations.spec.ts",
			dependencies: ["setup", "customer", "returns"],
			fullyParallel: false,
			use: {
				...devices["Desktop Chrome"],
				storageState: "e2e/.auth/customer.json",
			},
		},
		{
			// Runs after every project that shares the customer session: the
			// specs assert unread-count deltas on that account. Serial mode
			// inside the spec keeps the reservation/staff/sale steps ordered.
			name: "notifications",
			testMatch: "**/notifications.spec.ts",
			dependencies: [
				"setup",
				"reservations",
				"customer",
				"loyalty",
				"measurements",
				"admin",
				"returns",
				"priority",
			],
			fullyParallel: false,
			use: { ...devices["Desktop Chrome"] },
		},
		{
			name: "pwa",
			testMatch: "**/pwa.spec.ts",
			dependencies: ["setup"],
			fullyParallel: false,
			use: { ...devices["Desktop Chrome"] },
		},
	],
	webServer: [
		{
			command: "bun run --cwd apps/server dev",
			url: "http://localhost:3000",
			reuseExistingServer: !process.env.CI,
			timeout: 180_000,
		},
		{
			command: "bun run --cwd apps/web dev",
			url: "http://localhost:3001",
			reuseExistingServer: !process.env.CI,
			timeout: 180_000,
			env: { NEXT_PUBLIC_ENABLE_SW: "1" },
		},
	],
});
