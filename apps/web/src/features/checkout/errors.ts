/**
 * Customer-facing checkout error messages. The API is authoritative; this
 * only maps tRPC error codes to actionable text without leaking stack traces.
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

export function isUnauthorizedError(error: unknown): boolean {
	return readCode(error) === "UNAUTHORIZED";
}

export function getCheckoutErrorMessage(error: unknown): string {
	switch (readCode(error)) {
		case "UNAUTHORIZED":
			return "Your session has expired. Sign in again to continue.";
		case "CONFLICT":
			return "Some pieces in your bag are no longer available at this branch. Update your bag and try again.";
		case "NOT_FOUND":
			return "One of the pieces in your bag is no longer available. Remove it and try again.";
		case "BAD_REQUEST":
			return readMessage(error) ?? "Check your order details and try again.";
		default:
			return readMessage(error) ?? "Something went wrong. Please try again.";
	}
}
