import { parseKesToMinor } from "@/lib/money";

/** A-010: JPEG, PNG or WebP up to 5 MB, checked in the browser too. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

const ACCEPTED_IMAGE_TYPES = new Set(IMAGE_ACCEPT.split(","));

/** Returns a human-readable problem with the chosen file, or null when valid. */
export function validateImageFile(file: File): string | null {
	if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
		return "Choose a JPEG, PNG or WebP image.";
	}
	if (file.size > MAX_IMAGE_BYTES) {
		return "Images must be 5 MB or smaller.";
	}
	if (file.size === 0) {
		return "That file is empty. Choose another image.";
	}
	return null;
}

export type KesParseResult = { minor: number | null; error: string | null };

/** Parse an optional KES field (price override, cost) exactly to minor units. */
export function parseOptionalKes(input: string): KesParseResult {
	if (input.trim() === "") {
		return { minor: null, error: null };
	}
	const minor = parseKesToMinor(input);
	if (minor === null) {
		return {
			minor: null,
			error: "Enter a KES amount like 8,500 or 8500.50.",
		};
	}
	return { minor, error: null };
}

/** Parse a required KES field (base price) exactly to minor units. */
export function parseRequiredKes(input: string): KesParseResult {
	if (input.trim() === "") {
		return { minor: null, error: "Enter a price in KES." };
	}
	const minor = parseKesToMinor(input);
	if (minor === null) {
		return {
			minor: null,
			error: "Enter a valid KES amount, e.g. 8,500 or 8500.50.",
		};
	}
	return { minor, error: null };
}
