import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

import { beforeEach, describe, expect, it, vi } from "vitest";

type FetchEvent = {
	request: { method: string; url: string; mode: string };
	respondWith: (response: Promise<unknown>) => void;
	waitUntil: (promise: Promise<unknown>) => void;
};

type Listener = (event: FetchEvent) => void;

type ServiceWorkerHarness = {
	fetch: ReturnType<typeof vi.fn>;
	fireFetch: (request: FetchEvent["request"]) => Promise<unknown> | undefined;
	install: () => Promise<unknown>;
	activate: () => Promise<unknown>;
	cacheNames: () => string[];
	seedCache: (name: string) => void;
};

function loadServiceWorker(): ServiceWorkerHarness {
	const listeners: Record<string, Listener[]> = {};
	const cacheEntries = new Map<string, Map<string, unknown>>();

	function cacheKey(request: string | { url: string }) {
		const url = typeof request === "string" ? request : request.url;
		return url.startsWith("http") ? new URL(url).pathname : url;
	}

	function openCache(name: string) {
		let entries = cacheEntries.get(name);
		if (!entries) {
			entries = new Map();
			cacheEntries.set(name, entries);
		}
		return {
			match: async (request: string | { url: string }) =>
				entries.get(cacheKey(request)),
			put: async (request: { url: string }, response: unknown) => {
				entries.set(cacheKey(request), response);
			},
			addAll: async (urls: string[]) => {
				for (const url of urls) {
					entries.set(url, { url, ok: true, type: "basic" });
				}
			},
		};
	}

	const fetch = vi.fn();
	const sandbox = {
		self: {
			addEventListener: (type: string, listener: Listener) => {
				const registered = listeners[type] ?? [];
				registered.push(listener);
				listeners[type] = registered;
			},
			location: { origin: "http://localhost:3123" },
			skipWaiting: vi.fn(),
			clients: { claim: vi.fn() },
		},
		caches: {
			open: async (name: string) => openCache(name),
			keys: async () => [...cacheEntries.keys()],
			delete: async (name: string) => cacheEntries.delete(name),
		},
		fetch,
		URL,
		Response: { error: () => ({ error: true }) },
		console,
	};

	vm.runInNewContext(
		readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8"),
		sandbox,
	);

	function fire(type: "install" | "activate" | "fetch", event: FetchEvent) {
		for (const listener of listeners[type] ?? []) {
			listener(event);
		}
	}

	function fireFetch(request: FetchEvent["request"]) {
		let responded: Promise<unknown> | undefined;
		fire("fetch", {
			request,
			respondWith: (response) => {
				responded = response;
			},
			waitUntil: () => undefined,
		});
		return responded;
	}

	return {
		fetch,
		fireFetch,
		install: async () => {
			let work: Promise<unknown> | undefined;
			fire("install", {
				request: { method: "GET", url: "", mode: "" },
				respondWith: () => undefined,
				waitUntil: (promise) => {
					work = promise;
				},
			});
			await work;
		},
		activate: async () => {
			let work: Promise<unknown> | undefined;
			fire("activate", {
				request: { method: "GET", url: "", mode: "" },
				respondWith: () => undefined,
				waitUntil: (promise) => {
					work = promise;
				},
			});
			await work;
		},
		cacheNames: () => [...cacheEntries.keys()],
		seedCache: (name: string) => {
			cacheEntries.set(name, new Map());
		},
	};
}

describe("service worker routing", () => {
	let sw: ServiceWorkerHarness;

	beforeEach(async () => {
		sw = loadServiceWorker();
		await sw.install();
	});

	it("ignores non-GET requests", () => {
		expect(
			sw.fireFetch({
				method: "POST",
				url: "http://localhost:3123/checkout",
				mode: "cors",
			}),
		).toBeUndefined();
	});

	it("ignores cross-origin requests", () => {
		expect(
			sw.fireFetch({
				method: "GET",
				url: "https://example.com/trpc/thing",
				mode: "cors",
			}),
		).toBeUndefined();
	});

	it.each(["/trpc/cart", "/api/auth/session", "/_next/webpack-hmr"])(
		"ignores %s",
		(path) => {
			expect(
				sw.fireFetch({
					method: "GET",
					url: `http://localhost:3123${path}`,
					mode: "cors",
				}),
			).toBeUndefined();
		},
	);

	it("leaves other same-origin requests network-only", () => {
		expect(
			sw.fireFetch({
				method: "GET",
				url: "http://localhost:3123/products/JB-DR-001",
				mode: "cors",
			}),
		).toBeUndefined();
	});

	it("serves navigations network-first", async () => {
		const networkResponse = { from: "network" };
		sw.fetch.mockResolvedValue(networkResponse);

		const response = await sw.fireFetch({
			method: "GET",
			url: "http://localhost:3123/checkout",
			mode: "navigate",
		});

		expect(response).toBe(networkResponse);
		expect(sw.fetch).toHaveBeenCalledTimes(1);
	});

	it("falls back to the offline page when a navigation fails", async () => {
		sw.fetch.mockRejectedValue(new TypeError("offline"));

		const response = await sw.fireFetch({
			method: "GET",
			url: "http://localhost:3123/checkout",
			mode: "navigate",
		});

		expect(response).toMatchObject({ url: "/offline.html" });
	});

	it("caches hashed Next.js static assets cache-first", async () => {
		const asset = { ok: true, type: "basic", clone: () => ({ cloned: true }) };
		sw.fetch.mockResolvedValue(asset);

		await sw.fireFetch({
			method: "GET",
			url: "http://localhost:3123/_next/static/chunks/app.js",
			mode: "cors",
		});
		await sw.fireFetch({
			method: "GET",
			url: "http://localhost:3123/_next/static/chunks/app.js",
			mode: "cors",
		});

		expect(sw.fetch).toHaveBeenCalledTimes(1);
	});

	it("serves precached icons cache-first", async () => {
		const response = await sw.fireFetch({
			method: "GET",
			url: "http://localhost:3123/icons/icon-192.png",
			mode: "cors",
		});

		expect(response).toMatchObject({ url: "/icons/icon-192.png" });
		expect(sw.fetch).not.toHaveBeenCalled();
	});

	it("deletes old versions of its own caches on activate", async () => {
		sw.seedCache("jamcas-shell-v0");
		sw.seedCache("other-app-cache");

		await sw.activate();

		expect(sw.cacheNames()).toEqual(
			expect.arrayContaining(["jamcas-shell-v1", "other-app-cache"]),
		);
		expect(sw.cacheNames()).not.toContain("jamcas-shell-v0");
	});
});
