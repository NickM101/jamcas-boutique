/**
 * Measurement helpers.
 *
 * Values are stored by the API as decimal centimetres; the unit toggle is a
 * display preference only. Inch input is converted back to the half-centimetre
 * grid the API stores, so nothing is ever sent as inches.
 */

export type MeasurementUnitValue = "CM" | "IN";

export const MEASUREMENT_TIME_ZONE = "Africa/Nairobi";

export const MIN_CM = 20;
export const MAX_CM = 300;

export const MEASUREMENT_FIELDS = [
	{ key: "bustCm", label: "Bust" },
	{ key: "waistCm", label: "Waist" },
	{ key: "hipsCm", label: "Hips" },
	{ key: "heightCm", label: "Height" },
	{ key: "inseamCm", label: "Inseam" },
	{ key: "shoulderCm", label: "Shoulder" },
	{ key: "sleeveCm", label: "Sleeve" },
] as const;

export type MeasurementFieldKey = (typeof MEASUREMENT_FIELDS)[number]["key"];

export function unitLabel(unit: MeasurementUnitValue): string {
	return unit === "CM" ? "cm" : "in";
}

/** Snap a centimetre value to the half-centimetre grid stored by the API. */
export function roundToHalfCm(cm: number): number {
	return Math.round(cm * 2) / 2;
}

export function cmToInches(cm: number): number {
	return cm / 2.54;
}

/** Compact decimal, at most one fraction digit: 91.5 -> "91.5", 90 -> "90". */
export function formatMeasurementNumber(value: number): string {
	return new Intl.NumberFormat("en-KE", { maximumFractionDigits: 1 }).format(
		value,
	);
}

/** Format one stored centimetre value in the chosen display unit. */
export function formatMeasurementValue(
	cm: number | null | undefined,
	unit: MeasurementUnitValue,
): string | null {
	if (cm === null || cm === undefined) {
		return null;
	}
	const value = unit === "CM" ? cm : cmToInches(cm);
	return `${formatMeasurementNumber(value)} ${unitLabel(unit)}`;
}

/** Medium date in the boutique timezone, e.g. "14 Dec 2026". */
export function formatMeasurementDate(value: string | Date): string {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeZone: MEASUREMENT_TIME_ZONE,
	}).format(date);
}

export type ParsedMeasurement = {
	/** Value in centimetres, or null when the input is empty or invalid. */
	cm: number | null;
	error: string | null;
};

/**
 * Parse one typed value. Empty is allowed (the field is optional); everything
 * else must land on the 20-300 cm half-centimetre grid the API enforces.
 */
export function parseMeasurementInput(
	raw: string,
	unit: MeasurementUnitValue,
): ParsedMeasurement {
	const trimmed = raw.trim().replace(",", ".");
	if (trimmed === "") {
		return { cm: null, error: null };
	}

	const typed = Number(trimmed);
	if (!Number.isFinite(typed)) {
		return { cm: null, error: "Enter a number." };
	}

	const cm = unit === "CM" ? typed : roundToHalfCm(typed * 2.54);
	if (cm < MIN_CM || cm > MAX_CM) {
		return { cm: null, error: `Must be between ${MIN_CM} and ${MAX_CM} cm.` };
	}
	if (!Number.isInteger(cm * 2)) {
		return { cm: null, error: "Use whole or half centimetres." };
	}

	return { cm, error: null };
}

/** Render one stored centimetre value as an input string in the display unit. */
export function cmToInput(
	cm: number | null,
	unit: MeasurementUnitValue,
): string {
	if (cm === null) {
		return "";
	}
	if (unit === "CM") {
		return String(cm);
	}
	return String(Math.round(cmToInches(cm) * 10) / 10);
}

/** Convert a typed value when the display unit changes; invalid text is kept. */
export function convertInput(
	raw: string,
	from: MeasurementUnitValue,
	to: MeasurementUnitValue,
): string {
	if (from === to || raw.trim() === "") {
		return raw;
	}

	const parsed = parseMeasurementInput(raw, from);
	if (parsed.cm === null) {
		return raw;
	}

	const value = to === "CM" ? parsed.cm : cmToInches(parsed.cm);
	return String(Math.round(value * 10) / 10);
}
