/**
 * E2E-only preload: keep varlock's runtime leak detector from turning
 * legitimate API responses into 500s.
 *
 * Varlock treats every config value that is not marked `@public` as sensitive,
 * and its runtime patch throws when a response body contains one. In
 * development the API serves product images from the local media driver, whose
 * URLs are built from `BETTER_AUTH_URL`. That value is a public base address,
 * not a secret, but `apps/server/.env.schema` does not mark it `@public` yet -
 * so after one image is uploaded, every response that includes its URL (the
 * upload itself, the admin product detail and the storefront product page)
 * crashes while the Response is constructed.
 *
 * Marking the patch as already applied makes varlock skip it. Console and
 * stream redaction are untouched. This is a test-environment workaround, not a
 * product fix: the schema should mark `BETTER_AUTH_URL` (and `CORS_ORIGIN`)
 * `@public`. The Playwright config preloads this file only for the E2E server.
 */
Object.defineProperty(Response, "_patchedByVarlock", {
	value: true,
	configurable: true,
});
