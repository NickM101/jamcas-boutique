/**
 * Boutique colour names are free text entered by staff. The storefront shows
 * colours as swatches, so each name is mapped to a representative CSS colour;
 * unknown names fall back to a neutral stone rather than rendering nothing.
 */
const NAMED_COLOURS: Record<string, string> = {
	beige: "#e8dcc8",
	black: "#1c1917",
	blue: "#2563eb",
	brown: "#7c5a3a",
	burgundy: "#6d1f2c",
	charcoal: "#3f3f46",
	cream: "#f5edda",
	emerald: "#146b4b",
	gold: "#c9a227",
	gray: "#9ca3af",
	green: "#2f6b45",
	grey: "#9ca3af",
	ivory: "#f4efe4",
	lilac: "#b9a0d0",
	maroon: "#651c2b",
	navy: "#1e293b",
	olive: "#6b7a3a",
	orange: "#c2661f",
	peach: "#f0b49a",
	pink: "#db7093",
	purple: "#7e3f98",
	red: "#b91c1c",
	rose: "#c96a7a",
	sand: "#d8c3a5",
	silver: "#c0c0c0",
	teal: "#0f766e",
	white: "#f8f8f6",
	yellow: "#d4a72c",
};

const FALLBACK = "#a8a29e";

/** CSS colour for a boutique colour name, e.g. "Emerald" -> a deep green. */
export function colourSwatch(name: string): string {
	const key = name.trim().toLowerCase();
	if (NAMED_COLOURS[key]) {
		return NAMED_COLOURS[key];
	}

	for (const part of key.split(/[^a-z]+/)) {
		const match = NAMED_COLOURS[part];
		if (match) {
			return match;
		}
	}

	return FALLBACK;
}
