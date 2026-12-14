import { getErrorCode, getErrorMessage } from "@/app/staff/_lib/errors";

export type ApiErrorView = {
	code: string | null;
	message: string;
};

/**
 * Normalise tRPC errors and upload errors into one shape for inline display.
 * Upload errors carry `code` directly; tRPC errors carry `data.code`.
 */
export function toApiErrorView(error: unknown): ApiErrorView {
	let code = getErrorCode(error);
	if (
		code === null &&
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		typeof (error as { code?: unknown }).code === "string"
	) {
		code = (error as { code: string }).code;
	}

	return { code, message: getErrorMessage(error) };
}

export function isConflictError(error: unknown): boolean {
	return toApiErrorView(error).code === "CONFLICT";
}

export function isForbiddenError(error: unknown): boolean {
	return toApiErrorView(error).code === "FORBIDDEN";
}
