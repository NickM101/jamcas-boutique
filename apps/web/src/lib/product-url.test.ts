import { describe, expect, it } from "vitest";

import { canonicalProductPath, productPath } from "./product-url";

describe("product URLs", () => {
	it("builds the canonical product path from a slug", () => {
		expect(productPath("aurora-maxi-dress")).toBe(
			"/products/aurora-maxi-dress",
		);
	});

	it("redirects a legacy style number to the canonical slug", () => {
		expect(canonicalProductPath("JB-DR-001", "aurora-maxi-dress")).toBe(
			"/products/aurora-maxi-dress",
		);
	});

	it("redirects a non-canonical casing to the canonical slug", () => {
		expect(canonicalProductPath("Aurora-Maxi-Dress", "aurora-maxi-dress")).toBe(
			"/products/aurora-maxi-dress",
		);
	});

	it("does not redirect when the requested value is already the slug", () => {
		expect(
			canonicalProductPath("aurora-maxi-dress", "aurora-maxi-dress"),
		).toBeNull();
	});
});
