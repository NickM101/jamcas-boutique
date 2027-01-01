import { describe, expect, it } from "vitest";

import {
	formatMoneyMinor,
	formatSaleDateTime,
	formatSaleMonth,
	formatVariant,
} from "./format";

describe("checkout formatting", () => {
	it("formats integer minor units as KES", () => {
		expect(formatMoneyMinor(850_000)).toBe("KES 8,500");
		expect(formatMoneyMinor(1)).toBe("KES 0.01");
		expect(formatMoneyMinor(0)).toBe("KES 0");
	});

	it("returns a fallback for missing or invalid money", () => {
		expect(formatMoneyMinor(null)).toBe("Price unavailable");
		expect(formatMoneyMinor(undefined)).toBe("Price unavailable");
		expect(formatMoneyMinor(Number.NaN)).toBe("Price unavailable");
	});

	it("formats the month and year for grouping, tolerating bad values", () => {
		expect(formatSaleMonth("2026-12-14T06:00:00.000Z")).toBe("December 2026");
		expect(formatSaleMonth("2026-11-02T06:00:00.000Z")).toBe("November 2026");
		expect(formatSaleMonth(null)).toBe("Date unavailable");
		expect(formatSaleMonth("not-a-date")).toBe("Date unavailable");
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
