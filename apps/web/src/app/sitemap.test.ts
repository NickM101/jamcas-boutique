import { afterEach, describe, expect, test } from "vitest";

import robots from "./robots";
import sitemap from "./sitemap";

const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
	if (originalSiteUrl === undefined) {
		delete process.env.NEXT_PUBLIC_SITE_URL;
	} else {
		process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
	}
});

describe("sitemap", () => {
	test("lists only public routes under the configured site URL", () => {
		process.env.NEXT_PUBLIC_SITE_URL = "https://jamcas.example.com/";

		const entries = sitemap();
		const urls = entries.map((entry) => entry.url);

		expect(urls).toContain("https://jamcas.example.com");
		expect(urls).toContain("https://jamcas.example.com/shop");
		expect(urls).toContain("https://jamcas.example.com/terms");
		expect(urls).toContain("https://jamcas.example.com/privacy");
		expect(urls).toContain("https://jamcas.example.com/returns");
		expect(urls).toContain("https://jamcas.example.com/payments");
		expect(urls).toContain("https://jamcas.example.com/sitemap");
		expect(urls.some((url) => url.includes("/staff"))).toBe(false);
		expect(urls.some((url) => url.includes("/account"))).toBe(false);
		expect(urls.some((url) => url.includes("/checkout"))).toBe(false);
	});
});

describe("robots", () => {
	test("points crawlers at the sitemap and disallows private areas", () => {
		process.env.NEXT_PUBLIC_SITE_URL = "https://jamcas.example.com";

		const result = robots();

		expect(result.sitemap).toBe("https://jamcas.example.com/sitemap.xml");
		expect(result.host).toBe("https://jamcas.example.com");
		const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
		expect(rule?.disallow).toContain("/staff");
		expect(rule?.disallow).toContain("/account");
		expect(rule?.disallow).toContain("/checkout");
	});
});
