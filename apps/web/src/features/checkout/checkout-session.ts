/**
 * Non-sensitive memory of the latest checkout attempt, kept in sessionStorage
 * so the confirmation page can tell the local mock provider (which returns no
 * authorization URL) from a real provider redirect. No contact, payment or
 * order data is stored here.
 */

const KEY_PREFIX = "jamcas.checkout.attempt.";

export type CheckoutAttempt = {
	authorizationUrl: string | null;
};

function key(reference: string): string {
	return `${KEY_PREFIX}${reference}`;
}

export function rememberCheckoutAttempt(
	reference: string,
	authorizationUrl: string | null,
): void {
	try {
		sessionStorage.setItem(
			key(reference),
			JSON.stringify({ authorizationUrl } satisfies CheckoutAttempt),
		);
	} catch {
		// Storage can be unavailable (private mode); the confirmation page then
		// falls back to a safe "check payment status" label.
	}
}

export function readCheckoutAttempt(reference: string): CheckoutAttempt | null {
	try {
		const raw = sessionStorage.getItem(key(reference));
		if (!raw) {
			return null;
		}
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") {
			return null;
		}
		const authorizationUrl = (parsed as { authorizationUrl?: unknown })
			.authorizationUrl;
		if (authorizationUrl === null || typeof authorizationUrl === "string") {
			return { authorizationUrl };
		}
		return null;
	} catch {
		return null;
	}
}

/**
 * True when the payment was initialized without a provider URL, i.e. the
 * offline mock. Falls back to the local API URL so a reload in a new tab still
 * gets the clearly-labelled test-mode button in development.
 */
export function isMockPaymentAttempt(reference: string): boolean {
	const attempt = readCheckoutAttempt(reference);
	if (attempt) {
		return attempt.authorizationUrl === null;
	}

	const serverUrl = process.env.NEXT_PUBLIC_SERVER_URL;
	return Boolean(serverUrl && /localhost|127\.0\.0\.1/.test(serverUrl));
}
