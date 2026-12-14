import { describe, expect, it } from "vitest";

import {
	cmToInput,
	convertInput,
	formatMeasurementDate,
	formatMeasurementValue,
	parseMeasurementInput,
	roundToHalfCm,
} from "./format";

describe("measurement formatting", () => {
	it("formats centimetres and inches from the same stored value", () => {
		expect(formatMeasurementValue(91.5, "CM")).toBe("91.5 cm");
		expect(formatMeasurementValue(91.5, "IN")).toBe("36 in");
		expect(formatMeasurementValue(null, "CM")).toBeNull();
	});

	it("renders stored values as input strings in the display unit", () => {
		expect(cmToInput(91.5, "CM")).toBe("91.5");
		expect(cmToInput(91.5, "IN")).toBe("36");
		expect(cmToInput(null, "IN")).toBe("");
	});

	it("formats the snapshot date in the boutique timezone", () => {
		expect(formatMeasurementDate("2026-12-14T09:00:00.000Z")).toBe(
			"14 Dec 2026",
		);
		expect(formatMeasurementDate("not-a-date")).toBe("—");
	});
});

describe("measurement parsing", () => {
	it("accepts empty optional fields", () => {
		expect(parseMeasurementInput("", "CM")).toEqual({ cm: null, error: null });
	});

	it("accepts half centimetres", () => {
		expect(parseMeasurementInput("91.5", "CM")).toEqual({
			cm: 91.5,
			error: null,
		});
	});

	it("rejects values outside 20-300 cm", () => {
		expect(parseMeasurementInput("10", "CM").error).toBe(
			"Must be between 20 and 300 cm.",
		);
		expect(parseMeasurementInput("301", "CM").error).toBe(
			"Must be between 20 and 300 cm.",
		);
	});

	it("rejects values off the half-centimetre grid", () => {
		expect(parseMeasurementInput("20.3", "CM").error).toBe(
			"Use whole or half centimetres.",
		);
	});

	it("rejects non-numeric input", () => {
		expect(parseMeasurementInput("abc", "CM").error).toBe("Enter a number.");
	});

	it("rounds inch input onto the half-centimetre grid", () => {
		expect(roundToHalfCm(36 * 2.54)).toBe(91.5);
		expect(parseMeasurementInput("36", "IN")).toEqual({
			cm: 91.5,
			error: null,
		});
	});

	it("converts typed values when the display unit changes", () => {
		expect(convertInput("91.5", "CM", "IN")).toBe("36");
		expect(convertInput("36", "IN", "CM")).toBe("91.5");
		expect(convertInput("", "CM", "IN")).toBe("");
		expect(convertInput("abc", "CM", "IN")).toBe("abc");
	});
});
