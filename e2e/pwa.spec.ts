import { expect, type Page, test } from "@playwright/test";

/**
 * PWA installability and offline fallback through the real service worker.
 *
 * The web dev server runs with NEXT_PUBLIC_ENABLE_SW=1 (see
 * playwright.config.ts) because the service worker is otherwise only
 * registered in production builds. Caches are per browser context, so each
 * test starts from a clean cache and the project runs without parallelism to
 * keep service worker installation deterministic.
 */

const PRODUCT_PATH = "/products/JB-TP-001";
const INSTALL_DISMISS_KEY = "jamcas:pwa-install-dismissed";
const INSTALL_PROMPT_NAME = "Install Jamcas Boutique";

/** Dispatch a synthetic beforeinstallprompt event with mocked prompt APIs. */
async function dispatchInstallPrompt(page: Page) {
	await page.evaluate(() => {
		const event = new Event("beforeinstallprompt", { cancelable: true });
		Object.assign(event, {
			prompt: async () => {
				(
					window as Window & { __installPromptCalled?: boolean }
				).__installPromptCalled = true;
			},
			userChoice: Promise.resolve({
				outcome: "accepted",
				platform: "web",
			}),
		});
		window.dispatchEvent(event);
	});
}

/**
 * The install prompt listens after hydration, so dispatch the event until the
 * prompt renders instead of assuming the page is interactive immediately.
 */
async function expectInstallPrompt(page: Page) {
	const prompt = page.getByRole("region", { name: INSTALL_PROMPT_NAME });
	await expect
		.poll(async () => {
			await dispatchInstallPrompt(page);
			return prompt.count();
		})
		.toBe(1);
	return prompt;
}

/** Keep dispatching for a moment so a late hydration would still show a prompt. */
async function dispatchInstallPromptRepeatedly(page: Page, attempts = 8) {
	for (let attempt = 0; attempt < attempts; attempt += 1) {
		await dispatchInstallPrompt(page);
		await page.waitForTimeout(200);
	}
}

/**
 * Register the service worker, reload so the page is controlled by it, and
 * wait until navigations are actually intercepted.
 */
async function waitForServiceWorkerControl(page: Page) {
	await page.goto("/");
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (!navigator.serviceWorker.controller) {
			await new Promise<void>((resolve) => {
				navigator.serviceWorker.addEventListener(
					"controllerchange",
					() => resolve(),
					{ once: true },
				);
			});
		}
	});
	await page.reload();
	await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

/** Assert the cached offline shell is what an offline navigation shows. */
async function expectOfflineFallback(page: Page) {
	await expect(
		page.getByRole("heading", { name: /You.re offline/ }),
	).toBeVisible();
	await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
	await expect(
		page.getByText(
			/Live stock, prices, reservations and payments are unavailable/,
		),
	).toBeVisible();
}

test("home page advertises the manifest and every icon resolves", async ({
	page,
	request,
}) => {
	await page.goto("/");

	await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
		"href",
		"/manifest.webmanifest",
	);
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
		"content",
		"#1f4d3a",
	);

	const response = await request.get("/manifest.webmanifest");
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toContain("manifest");

	const manifest = await response.json();
	expect(manifest.name).toBeTruthy();
	expect(manifest.short_name).toBeTruthy();
	expect(manifest.display).toBe("standalone");

	const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
	expect(sizes).toContain("192x192");
	expect(sizes).toContain("512x512");

	for (const icon of manifest.icons as { src: string }[]) {
		const iconResponse = await request.get(icon.src);
		expect(iconResponse.status(), icon.src).toBe(200);
		expect(iconResponse.headers()["content-type"], icon.src).toMatch(
			/^image\//,
		);
	}
});

test("install prompt appears, can be dismissed, and stays dismissed", async ({
	page,
}) => {
	await page.goto("/");

	const prompt = await expectInstallPrompt(page);
	await expect(prompt.getByRole("button", { name: "Install" })).toBeVisible();

	await prompt.getByRole("button", { name: "Later" }).click();
	await expect(prompt).toBeHidden();
	expect(
		await page.evaluate(
			(key) => localStorage.getItem(key),
			INSTALL_DISMISS_KEY,
		),
	).toBe("1");

	await page.reload();
	await dispatchInstallPromptRepeatedly(page);
	await expect(
		page.getByRole("region", { name: INSTALL_PROMPT_NAME }),
	).toHaveCount(0);
	expect(
		await page.evaluate(
			(key) => localStorage.getItem(key),
			INSTALL_DISMISS_KEY,
		),
	).toBe("1");
});

test("install prompt is suppressed in standalone display mode", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const originalMatchMedia = window.matchMedia.bind(window);
		window.matchMedia = (query: string) => {
			if (query === "(display-mode: standalone)") {
				return {
					matches: true,
					media: query,
					onchange: null,
					addListener: () => {},
					removeListener: () => {},
					addEventListener: () => {},
					removeEventListener: () => {},
					dispatchEvent: () => false,
				} as MediaQueryList;
			}
			return originalMatchMedia(query);
		};
	});

	await page.goto("/");
	expect(
		await page.evaluate(() => matchMedia("(display-mode: standalone)").matches),
	).toBe(true);

	await dispatchInstallPromptRepeatedly(page);
	await expect(
		page.getByRole("region", { name: INSTALL_PROMPT_NAME }),
	).toHaveCount(0);
});

test("offline navigation falls back to the cached offline page", async ({
	context,
	page,
}) => {
	await waitForServiceWorkerControl(page);

	try {
		await context.setOffline(true);
		await page.goto(PRODUCT_PATH);

		await expectOfflineFallback(page);
		await expect(page.getByTestId("product-price")).toHaveCount(0);
		await expect(page.getByText(/available for/)).toHaveCount(0);

		const cacheState = await page.evaluate(async () => {
			const keys = await caches.keys();
			const entries: { cache: string; paths: string[] }[] = [];
			for (const key of keys) {
				const cache = await caches.open(key);
				const requests = await cache.keys();
				entries.push({
					cache: key,
					paths: requests.map((request) => new URL(request.url).pathname),
				});
			}
			return { keys, entries };
		});

		expect(cacheState.keys.length).toBeGreaterThan(0);
		for (const key of cacheState.keys) {
			expect(key).toMatch(/^jamcas-(shell|static)-v1$/);
		}

		const cachedPaths = cacheState.entries.flatMap((entry) => entry.paths);
		expect(cachedPaths).toContain("/offline.html");
		expect(
			cachedPaths.filter(
				(path) => path.includes("/trpc") || path.includes("/api"),
			),
		).toEqual([]);
	} finally {
		await context.setOffline(false);
	}
});

test("offline product page never presents cached product data", async ({
	context,
	page,
}) => {
	await waitForServiceWorkerControl(page);

	await page.goto(PRODUCT_PATH);
	const productName = await page.getByRole("heading", { level: 1 }).innerText();
	const price = await page.getByTestId("product-price").innerText();
	const stock = await page.getByText(/available for/).innerText();
	expect(productName).toBeTruthy();
	expect(price).toContain("KES");

	try {
		await context.setOffline(true);
		await page.goto(PRODUCT_PATH);

		await expectOfflineFallback(page);
		await expect(page.getByText(productName)).toHaveCount(0);
		await expect(page.getByText(price)).toHaveCount(0);
		await expect(page.getByText(stock)).toHaveCount(0);
		await expect(page.getByTestId("product-price")).toHaveCount(0);
		await expect(page.getByText(/available for/)).toHaveCount(0);
	} finally {
		await context.setOffline(false);
	}
});
