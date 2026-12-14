import { describe, expect, it } from "vitest";

import { formatMoneyMinor, formatSaleDateTime, formatVariant } from "./format";

describe("checkout formatting", () => {
	it("formats integer minor units as KES", () => {
		expect(formatMoneyMinor(850_000)).toMatch(/8,500\.00/);
		expect(formatMoneyMinor(1)).toMatch(/0\.01/);
		expect(formatMoneyMinor(0)).toMatch(/0\.00/);
	});

	it("returns a fallback for missing or invalid money", () => {
		expect(formatMoneyMinor(null)).toBe("Price unavailable");
		expect(formatMoneyMinor(undefined)).toBe("Price unavailable");
		expect(formatMoneyMinor(Number.NaN)).toBe("Price unavailable");
	});

	it("labels a variant with size and colour", () => {
		expect(formatVariant("S", "Emerald")).toBe("S · Emerald");
		expect(formatVariant(null, null)).toBe("One size");
	});

	it("formats a sale date and tolerates missing values", () => {
		expect(formatSaleDateTime("2026-12-14T06:00:00.000Z")).toContain("2026");
		expect(formatSaleDateTime(null)).toBe("—");
		expect(formatSaleDateTime("not-a-date")).toBe("—");
	});
});
