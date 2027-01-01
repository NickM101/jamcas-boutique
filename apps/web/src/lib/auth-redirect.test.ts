import { describe, expect, it } from "vitest";

import {
	DEFAULT_AFTER_SIGN_IN,
	isSafeRedirectPath,
	safeRedirectPath,
	signInPath,
} from "./auth-redirect";

describe("auth redirects", () => {
	it("keeps same-origin relative paths", () => {
		expect(safeRedirectPath("/checkout/RSV-1?tab=pay")).toBe(
			"/checkout/RSV-1?tab=pay",
		);
		expect(isSafeRedirectPath("/staff/reservations")).toBe(true);
	});

	it("falls back to the account page for missing or unsafe targets", () => {
		for (const value of [
			undefined,
			null,
			"",
			"https://evil.example",
			"//evil.example",
			"/\\evil.example",
			"/\t/evil.example",
			"javascript:alert(1)",
			"/dashboard\nLocation: https://evil.example",
		]) {
			expect(safeRedirectPath(value)).toBe(DEFAULT_AFTER_SIGN_IN);
		}
	});

	it("only adds a redirect parameter for safe targets", () => {
		expect(signInPath("/checkout")).toBe("/login?redirect=%2Fcheckout");
		expect(signInPath("https://evil.example")).toBe("/login");
		expect(signInPath()).toBe("/login");
	});
});
