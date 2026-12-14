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
