/** Shared formatting for staff screens. */

/** Date from the API can be a Date (server-side) or an ISO string (wire). */
export function formatDateTime(
	value: string | Date | null | undefined,
	timeZone?: string,
): string {
	if (!value) {
		return "—";
	}

	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone,
	}).format(date);
}

/** Size and colour are nullable in the catalogue. */
export function formatVariant(
	size: string | null,
	colour: string | null,
): string {
	return [size ?? "One size", colour].filter(Boolean).join(" · ");
}
