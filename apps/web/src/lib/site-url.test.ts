import { describe, expect, test } from "vitest";

import { getSiteUrl } from "./site-url";

describe("getSiteUrl", () => {
	test("prefers NEXT_PUBLIC_SITE_URL and strips path and trailing slash", () => {
		expect(
			getSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://jamcas.example.com/" }),
		).toBe("https://jamcas.example.com");
	});

	test("falls back to the Vercel deployment URL", () => {
		expect(getSiteUrl({ VERCEL_URL: "jamcas.vercel.app" })).toBe(
			"https://jamcas.vercel.app",
		);
	});

	test("falls through on an invalid configured URL", () => {
		expect(
			getSiteUrl({
				NEXT_PUBLIC_SITE_URL: "not a url",
				VERCEL_URL: "preview.vercel.app/",
			}),
		).toBe("https://preview.vercel.app");
	});

	test("falls back to localhost for local development", () => {
		expect(getSiteUrl({})).toBe("http://localhost:3001");
	});
});
