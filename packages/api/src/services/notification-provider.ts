/**
 * Notification delivery providers (N-001).
 *
 * The in-app inbox is the guaranteed channel because every notification is
 * persisted first. External delivery is best-effort behind this interface:
 * the console provider is used locally and in tests, Resend email is used when
 * `RESEND_API_KEY` is configured. Never log or return the API key.
 */

export type NotificationProviderInput = {
	to: string;
	subject: string;
	text: string;
};

export type NotificationProvider = {
	name: string;
	send(input: NotificationProviderInput): Promise<void>;
};

/** Safe fallback sender; deployments should set NOTIFICATION_FROM_EMAIL. */
export const DEFAULT_NOTIFICATION_FROM_EMAIL =
	"Jamcas Boutique <notifications@jamcas-boutique.co.ke>";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/**
 * Local/test provider: writes one structured JSON line per delivery. It never
 * receives secrets, and the notification text is already customer-facing.
 */
export class ConsoleNotificationProvider implements NotificationProvider {
	readonly name = "console";

	async send(input: NotificationProviderInput): Promise<void> {
		console.info(
			JSON.stringify({
				event: "notification.delivery",
				provider: this.name,
				to: input.to,
				subject: input.subject,
				text: input.text,
			}),
		);
	}
}

/** Resend email provider (https://resend.com/docs/api-reference/emails). */
export class ResendNotificationProvider implements NotificationProvider {
	readonly name = "resend";
	readonly #apiKey: string;
	readonly #from: string;

	constructor(apiKey: string, from: string) {
		if (!apiKey.trim()) {
			throw new Error("A Resend API key is required");
		}
		this.#apiKey = apiKey;
		this.#from = from.trim() || DEFAULT_NOTIFICATION_FROM_EMAIL;
	}

	async send(input: NotificationProviderInput): Promise<void> {
		const response = await fetch(RESEND_ENDPOINT, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${this.#apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: this.#from,
				to: [input.to],
				subject: input.subject,
				text: input.text,
			}),
		});

		if (!response.ok) {
			// The response body never contains the API key, but keep it short so
			// delivery_error stays useful without leaking provider internals.
			const detail = await response.text().catch(() => "");
			throw new Error(
				`Resend delivery failed (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`,
			);
		}
	}
}

/**
 * Select the configured provider (N-001): email when the key is present,
 * console otherwise. Read lazily so tests and scripts can set the env first.
 */
export function getNotificationProvider(
	env: { RESEND_API_KEY?: string; NOTIFICATION_FROM_EMAIL?: string } = {
		RESEND_API_KEY: process.env.RESEND_API_KEY,
		NOTIFICATION_FROM_EMAIL: process.env.NOTIFICATION_FROM_EMAIL,
	},
): NotificationProvider {
	const apiKey = env.RESEND_API_KEY?.trim();
	if (apiKey) {
		return new ResendNotificationProvider(
			apiKey,
			env.NOTIFICATION_FROM_EMAIL ?? DEFAULT_NOTIFICATION_FROM_EMAIL,
		);
	}
	return new ConsoleNotificationProvider();
}
