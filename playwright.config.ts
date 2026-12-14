import { defineConfig, devices } from "@playwright/test";

// E2E config lives at the repo root: tests are in ./e2e, the API runs on
// port 3000 and the web app on port 3001.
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
			name: "chromium",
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
		},
	],
});
