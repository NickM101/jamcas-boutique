/*
 * Jamcas Boutique service worker.
 *
 * Hand-written, no build plugin. It only precaches the offline shell, the
 * manifest and the app icons. API/tRPC/auth responses and anything customer
 * specific are never cached: they are ignored by the fetch handler.
 *
 * Bump CACHE_VERSION whenever the precached shell changes.
 */
const CACHE_VERSION = "v1";
const SHELL_CACHE = `jamcas-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `jamcas-static-${CACHE_VERSION}`;
const CACHE_PREFIX = "jamcas-";
const CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE];

const OFFLINE_URL = "/offline.html";
const SHELL_URLS = [
	OFFLINE_URL,
	"/manifest.webmanifest",
	"/icons/icon-192.png",
	"/icons/icon-512.png",
	"/icons/icon-maskable-512.png",
	"/icons/apple-touch-icon.png",
];

const BYPASS_PATHS = ["/trpc", "/api", "/_next/webpack-hmr"];

self.addEventListener("install", (event) => {
	event.waitUntil(
		caches
			.open(SHELL_CACHE)
			.then((cache) => cache.addAll(SHELL_URLS))
			.then(() => self.skipWaiting()),
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys
						.filter(
							(key) =>
								key.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(key),
						)
						.map((key) => caches.delete(key)),
				),
			)
			.then(() => self.clients.claim()),
	);
});

async function cacheFirst(request, cacheName) {
	const cache = await caches.open(cacheName);
	const cached = await cache.match(request);
	if (cached) {
		return cached;
	}
	const response = await fetch(request);
	if (response.ok && response.type === "basic") {
		cache.put(request, response.clone());
	}
	return response;
}

async function networkFirstNavigation(request) {
	try {
		return await fetch(request);
	} catch {
		const cache = await caches.open(SHELL_CACHE);
		return (await cache.match(OFFLINE_URL)) || Response.error();
	}
}

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.method !== "GET") {
		return;
	}

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) {
		return;
	}
	if (BYPASS_PATHS.some((path) => url.pathname.includes(path))) {
		return;
	}

	if (request.mode === "navigate") {
		event.respondWith(networkFirstNavigation(request));
		return;
	}

	if (
		url.pathname.startsWith("/_next/static") ||
		url.pathname.startsWith("/icons")
	) {
		event.respondWith(
			cacheFirst(
				request,
				url.pathname.startsWith("/icons") ? SHELL_CACHE : STATIC_CACHE,
			),
		);
	}
});
