import { describe, expect, it } from "vitest";

import { formatKes, minorToKesInput, parseKesToMinor } from "./money";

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

describe("parseKesToMinor", () => {
	it("parses whole shillings, separators and an optional KES prefix", () => {
		expect(parseKesToMinor("8500")).toBe(850_000);
		expect(parseKesToMinor("8,500")).toBe(850_000);
		expect(parseKesToMinor("KES 1,234.50")).toBe(123_450);
	});

	it("parses cents exactly", () => {
		expect(parseKesToMinor("0.01")).toBe(1);
		expect(parseKesToMinor("8500.5")).toBe(850_050);
	});

	it("rejects values that are not exact KES amounts", () => {
		expect(parseKesToMinor("")).toBeNull();
		expect(parseKesToMinor("abc")).toBeNull();
		expect(parseKesToMinor("10.001")).toBeNull();
		expect(parseKesToMinor("-100")).toBeNull();
	});
});

describe("minorToKesInput", () => {
	it("round-trips with parseKesToMinor", () => {
		expect(minorToKesInput(850_000)).toBe("8500");
		expect(minorToKesInput(850_050)).toBe("8500.50");
		expect(parseKesToMinor(minorToKesInput(123_456))).toBe(123_456);
	});
});
