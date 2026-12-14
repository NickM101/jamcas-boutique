import type { AdminImage } from "./types";

export type UploadImageInput = {
	file: File;
	productId: string;
	alt?: string;
};

/** Upload failures keep a tRPC-like `code` so the UI can treat them uniformly. */
export class UploadError extends Error {
	readonly code: string;

	constructor(message: string, code: string) {
		super(message);
		this.name = "UploadError";
		this.code = code;
	}
}

function uploadErrorCode(status: number): string {
	if (status === 401) return "UNAUTHORIZED";
	if (status === 403) return "FORBIDDEN";
	return "BAD_REQUEST";
}

/**
 * POST the image to the server's multipart endpoint (A-010). The API session
 * cookie authorizes the request; the server re-validates type and size.
 */
export async function uploadProductImage({
	file,
	productId,
	alt,
}: UploadImageInput): Promise<AdminImage> {
	const baseUrl = process.env.NEXT_PUBLIC_SERVER_URL;
	if (!baseUrl) {
		throw new UploadError(
			"The server URL is not configured.",
			"INTERNAL_SERVER_ERROR",
		);
	}

	const body = new FormData();
	body.append("file", file);
	body.append("productId", productId);
	if (alt?.trim()) {
		body.append("alt", alt.trim());
	}

	const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/media/upload`, {
		method: "POST",
		body,
		credentials: "include",
	});

	if (!response.ok) {
		const payload = (await response.json().catch(() => null)) as {
			error?: unknown;
		} | null;
		const message =
			typeof payload?.error === "string" && payload.error.length > 0
				? payload.error
				: `Upload failed (${response.status}).`;
		throw new UploadError(message, uploadErrorCode(response.status));
	}

	return (await response.json()) as AdminImage;
}
