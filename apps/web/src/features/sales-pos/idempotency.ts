/**
 * One idempotency key per cart (and per retried payment attempt) so a
 * double-submit cannot create a duplicate sale or payment. The API stores the
 * key and returns the existing sale on a retry.
 */
export function newIdempotencyKey(): string {
	if (
		typeof crypto !== "undefined" &&
		typeof crypto.randomUUID === "function"
	) {
		return crypto.randomUUID();
	}

	// jsdom and very old browsers may lack randomUUID; keep a unique fallback.
	return `pos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
