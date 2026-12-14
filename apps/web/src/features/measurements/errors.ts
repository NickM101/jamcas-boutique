/**
 * Customer-facing error messages. The API is authoritative; this only turns
 * thrown values into readable text without leaking stack traces.
 */
export function getMeasurementErrorMessage(error: unknown): string {
	if (error instanceof Error && error.message.trim()) {
		return error.message;
	}
	if (typeof error === "string" && error.trim()) {
		return error;
	}
	return "Something went wrong. Please try again.";
}
