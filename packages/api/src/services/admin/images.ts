import { ServiceError } from "../errors";

/** Product image limits (A-010). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES = [
	"image/jpeg",
	"image/png",
	"image/webp",
] as const;

export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

function startsWith(bytes: Uint8Array, signature: readonly number[]) {
	return signature.every((byte, index) => bytes[index] === byte);
}

/**
 * Detect an accepted image type from its magic bytes.
 *
 * Client MIME types and filenames are attacker-controlled, so the actual
 * content decides what is accepted (A-010).
 */
export function detectImageType(bytes: Uint8Array): AcceptedImageType | null {
	if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
		return "image/jpeg";
	}
	if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
		return "image/png";
	}
	// RIFF....WEBP
	if (
		startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		return "image/webp";
	}
	return null;
}

export type ValidateImageInput = {
	bytes: Uint8Array;
	/** MIME type declared by the client; never trusted on its own. */
	declaredType: string;
	size: number;
};

/**
 * Validate an uploaded product image: accepted declared type, at most 5 MB,
 * non-empty, and magic bytes that match one of the accepted formats. Returns
 * the detected content type to store.
 */
export function validateImageUpload(
	input: ValidateImageInput,
): AcceptedImageType {
	if (!ACCEPTED_IMAGE_TYPES.includes(input.declaredType as AcceptedImageType)) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Only JPEG, PNG and WebP images are accepted",
		);
	}
	if (input.size <= 0) {
		throw new ServiceError("BAD_REQUEST", "The uploaded file is empty");
	}
	if (input.size > MAX_IMAGE_BYTES) {
		throw new ServiceError("BAD_REQUEST", "Images must be at most 5 MB");
	}
	if (input.bytes.byteLength > MAX_IMAGE_BYTES) {
		throw new ServiceError("BAD_REQUEST", "Images must be at most 5 MB");
	}

	const detected = detectImageType(input.bytes);
	if (!detected) {
		throw new ServiceError(
			"BAD_REQUEST",
			"The file content is not a JPEG, PNG or WebP image",
		);
	}
	if (detected !== input.declaredType) {
		throw new ServiceError(
			"BAD_REQUEST",
			"The file content does not match its declared type",
		);
	}
	return detected;
}
