import type { Database } from "@jamcas-boutique/db";
import { newsletterSubscribers } from "@jamcas-boutique/db/schema/marketing";

/** Addresses are stored in one canonical form so the unique index is enough. */
export function normaliseEmail(email: string): string {
	return email.trim().toLowerCase();
}

export type NewsletterSignupResult = { subscribed: true };

/**
 * Idempotent newsletter signup.
 *
 * Re-submitting an address (including a different casing) succeeds without
 * creating a second row, and the response never reveals whether the address
 * was already on the list.
 */
export async function subscribe(
	db: Database,
	input: { email: string },
): Promise<NewsletterSignupResult> {
	await db
		.insert(newsletterSubscribers)
		.values({ email: normaliseEmail(input.email) })
		.onConflictDoNothing();

	return { subscribed: true };
}
