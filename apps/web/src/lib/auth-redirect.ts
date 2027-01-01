import type { Route } from "next";

/** Where a signed-in user lands when no valid return path was requested. */
export const DEFAULT_AFTER_SIGN_IN = "/account";

export const SIGN_IN_PATH = "/login";

/**
 * Only same-origin relative paths are safe redirect targets. Absolute URLs
 * (`https://evil.example`), protocol-relative URLs (`//evil.example`) and
 * backslash/control-character variants that browsers may normalise to `//`
 * are rejected.
 */
export function isSafeRedirectPath(value: unknown): value is string {
	if (
		typeof value !== "string" ||
		!value.startsWith("/") ||
		value.startsWith("//")
	) {
		return false;
	}

	// Browsers strip tabs/newlines and treat backslashes like slashes, which
	// could turn a "relative" path into a protocol-relative URL.
	for (const char of value) {
		const code = char.charCodeAt(0);
		if (char === "\\" || code < 0x20 || code === 0x7f) {
			return false;
		}
	}
	return true;
}

/** The requested path when it is safe, otherwise the account page. */
export function safeRedirectPath(value: unknown): Route {
	return (isSafeRedirectPath(value) ? value : DEFAULT_AFTER_SIGN_IN) as Route;
}

/** Sign-in URL that remembers the page the user was trying to reach. */
export function signInPath(next?: string | null): Route {
	return (
		isSafeRedirectPath(next)
			? `${SIGN_IN_PATH}?redirect=${encodeURIComponent(next)}`
			: SIGN_IN_PATH
	) as Route;
}
