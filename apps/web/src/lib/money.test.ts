import { describe, expect, it } from "vitest";

import { formatKes } from "./money";

describe("formatKes", () => {
	it("formats whole shillings with thousands separators", () => {
		expect(formatKes(850_000)).toBe("KES 8,500");
		expect(formatKes(0)).toBe("KES 0");
	});

	it("keeps cents when present", () => {
		expect(formatKes(850_050)).toBe("KES 8,500.50");
		expect(formatKes(1)).toBe("KES 0.01");
	});

	it("formats large amounts without floating point rounding", () => {
		expect(formatKes(123_456_789)).toBe("KES 1,234,567.89");
	});

	it("formats negative amounts with a leading sign", () => {
		expect(formatKes(-50_000)).toBe("-KES 500");
	});

	it("returns a fallback for missing or invalid values", () => {
		expect(formatKes(null)).toBe("Price unavailable");
		expect(formatKes(undefined)).toBe("Price unavailable");
		expect(formatKes(Number.NaN)).toBe("Price unavailable");
	});
});
