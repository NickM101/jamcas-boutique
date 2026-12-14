/**
 * Customer and staff facing return error messages. The API is authoritative;
 * this only maps error codes to actionable text without leaking stack traces.
 */

type TrpcLikeError = {
	message?: unknown;
	data?: { code?: unknown };
};

function readCode(error: unknown): string | null {
	if (!error || typeof error !== "object") {
		return null;
	}
	const data = (error as TrpcLikeError).data;
	return typeof data?.code === "string" ? data.code : null;
}

function readMessage(error: unknown): string | null {
	if (error instanceof Error && error.message.trim()) {
		return error.message;
	}
	if (typeof error === "string" && error.trim()) {
		return error;
	}
	return null;
}

export function getReturnErrorMessage(error: unknown): string {
	switch (readCode(error)) {
		case "UNAUTHORIZED":
			return "Your session has expired. Sign in again to continue.";
		case "FORBIDDEN":
			return "Your account does not have the required role at this branch.";
		case "NOT_FOUND":
			return "This return could not be found. Refresh the list and try again.";
		case "CONFLICT":
			return (
				readMessage(error) ??
				"This return has already moved on. Refresh and try again."
			);
		case "BAD_REQUEST":
			return readMessage(error) ?? "Check the return details and try again.";
		default:
			return readMessage(error) ?? "Something went wrong. Please try again.";
	}
}
