/**
 * Helpers for surfacing tRPC errors in staff UI without leaking stack traces.
 * The API is authoritative: these helpers only decide how an error is shown.
 */

/** Read `error.data.code` from a tRPC client error (or an equivalent test double). */
export function getErrorCode(error: unknown): string | null {
	if (typeof error !== "object" || error === null) {
		return null;
	}

	const data = (error as { data?: unknown }).data;
	if (typeof data !== "object" || data === null) {
		return null;
	}

	const code = (data as { code?: unknown }).code;
	return typeof code === "string" ? code : null;
}

type ZodIssue = { message?: unknown };

/** tRPC sends input-validation issues as a JSON string in `error.message`. */
function parseZodIssues(message: string): string | null {
	if (!message.trim().startsWith("[")) {
		return null;
	}

	try {
		const parsed: unknown = JSON.parse(message);
		if (!Array.isArray(parsed)) {
			return null;
		}

		const messages = parsed
			.map((issue) => (issue as ZodIssue).message)
			.filter(
				(value): value is string =>
					typeof value === "string" && value.length > 0,
			);

		return messages.length > 0 ? messages.join(" ") : null;
	} catch {
		return null;
	}
}

/** Human-readable message for any thrown value. */
export function getErrorMessage(error: unknown): string {
	if (error instanceof Error) {
		return parseZodIssues(error.message) ?? error.message;
	}
	if (typeof error === "string" && error.length > 0) {
		return error;
	}
	return "Something went wrong. Please try again.";
}

export function isForbidden(error: unknown): boolean {
	return getErrorCode(error) === "FORBIDDEN";
}

export function isUnauthorized(error: unknown): boolean {
	return getErrorCode(error) === "UNAUTHORIZED";
}
