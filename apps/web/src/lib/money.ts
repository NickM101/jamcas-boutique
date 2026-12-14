/**
 * Money is stored as integer minor units (KES cents) and formatted only at the
 * UI edge (P-001). Formatting uses integer arithmetic so no binary floating
 * point value can round a price.
 */
const CURRENCY = "KES";

function groupThousands(digits: string): string {
	return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Format integer KES minor units for display, e.g. 850000 -> "KES 8,500". */
export function formatKes(minorUnits: number | null | undefined): string {
	if (
		minorUnits === null ||
		minorUnits === undefined ||
		!Number.isFinite(minorUnits)
	) {
		return "Price unavailable";
	}

	const whole = Math.trunc(minorUnits);
	const sign = whole < 0 ? "-" : "";
	const absolute = Math.abs(whole);
	const major = Math.floor(absolute / 100);
	const cents = absolute % 100;
	const fraction = cents === 0 ? "" : `.${cents.toString().padStart(2, "0")}`;

	return `${sign}${CURRENCY} ${groupThousands(major.toString())}${fraction}`;
}

/**
 * Parse a KES amount typed by staff into integer minor units.
 *
 * Accepts an optional `KES` prefix, thousands separators and at most two
 * decimal places. Returns null for anything that cannot be represented
 * exactly, so callers never fall back to floating point money.
 */
export function parseKesToMinor(input: string): number | null {
	const cleaned = input
		.trim()
		.replace(/^kes\s*/i, "")
		.replace(/[,\s]/g, "");

	if (cleaned === "") {
		return null;
	}

	const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
	if (!match) {
		return null;
	}

	const whole = Number(match[1]);
	const cents = Number((match[2] ?? "").padEnd(2, "0"));
	if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(cents)) {
		return null;
	}

	const minor = whole * 100 + cents;
	return Number.isSafeInteger(minor) ? minor : null;
}

/** Render integer minor units as a plain KES input value, e.g. 850050 -> "8500.50". */
export function minorToKesInput(minorUnits: number): string {
	const whole = Math.trunc(minorUnits);
	const sign = whole < 0 ? "-" : "";
	const absolute = Math.abs(whole);
	const major = Math.floor(absolute / 100);
	const cents = absolute % 100;

	return `${sign}${major}${cents === 0 ? "" : `.${cents.toString().padStart(2, "0")}`}`;
}
