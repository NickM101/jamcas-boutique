import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "@jamcas-boutique/db";
import { paymentEvents, sales } from "@jamcas-boutique/db/schema/sales";
import { eq } from "drizzle-orm";

import { ServiceError } from "./errors";
import { confirmOnlinePayment } from "./sales";

/**
 * Payment provider abstraction (S-009).
 *
 * Paystack is used when PAYSTACK_SECRET_KEY is configured; otherwise a mock
 * provider keeps local development and tests offline. The secret key is never
 * logged or included in errors.
 */

export type PaymentInitializeInput = {
	email: string;
	amountMinor: number;
	currency: string;
	reference: string;
	callbackUrl?: string;
};

export type PaymentInitializeResult = {
	authorizationUrl: string | null;
	providerReference: string;
};

export type PaymentVerifyStatus = "PENDING" | "SUCCEEDED" | "FAILED";

export type PaymentVerifyResult = {
	status: PaymentVerifyStatus;
	amountMinor: number;
	providerReference: string;
	channel: string | null;
};

export type PaymentProvider = {
	readonly name: string;
	initialize(input: PaymentInitializeInput): Promise<PaymentInitializeResult>;
	verify(reference: string): Promise<PaymentVerifyResult>;
};

const PAYSTACK_BASE_URL = "https://api.paystack.co";

type PaystackInitializeResponse = {
	status?: boolean;
	message?: string;
	data?: { authorization_url?: string; reference?: string };
};

type PaystackVerifyResponse = {
	status?: boolean;
	message?: string;
	data?: {
		status?: string;
		amount?: number;
		reference?: string;
		channel?: string;
	};
};

export class PaystackProvider implements PaymentProvider {
	readonly name = "PAYSTACK";
	readonly #secretKey: string;

	constructor(secretKey: string) {
		if (!secretKey) {
			throw new Error("Paystack requires a secret key");
		}
		this.#secretKey = secretKey;
	}

	async initialize(
		input: PaymentInitializeInput,
	): Promise<PaymentInitializeResult> {
		const response = await fetch(
			`${PAYSTACK_BASE_URL}/transaction/initialize`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.#secretKey}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					email: input.email,
					amount: input.amountMinor,
					currency: input.currency,
					reference: input.reference,
					...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
				}),
			},
		);

		const body = (await response.json()) as PaystackInitializeResponse;
		if (!response.ok || !body.status || !body.data?.authorization_url) {
			throw new ServiceError(
				"CONFLICT",
				`Paystack could not initialize the payment (${body.message ?? response.status})`,
			);
		}

		return {
			authorizationUrl: body.data.authorization_url,
			providerReference: body.data.reference ?? input.reference,
		};
	}

	async verify(reference: string): Promise<PaymentVerifyResult> {
		const response = await fetch(
			`${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
			{ headers: { Authorization: `Bearer ${this.#secretKey}` } },
		);

		const body = (await response.json()) as PaystackVerifyResponse;
		if (!response.ok || !body.status || !body.data) {
			throw new ServiceError(
				"CONFLICT",
				`Paystack could not verify the payment (${body.message ?? response.status})`,
			);
		}

		const paystackStatus = body.data.status;
		return {
			status:
				paystackStatus === "success"
					? "SUCCEEDED"
					: paystackStatus === "failed"
						? "FAILED"
						: "PENDING",
			amountMinor: Number(body.data.amount ?? 0),
			providerReference: body.data.reference ?? reference,
			channel: body.data.channel ?? null,
		};
	}
}

/** Offline provider for local development and tests. */
export class MockPaymentProvider implements PaymentProvider {
	readonly name = "MOCK";
	readonly #amounts = new Map<string, number>();
	readonly #statuses = new Map<string, PaymentVerifyStatus>();

	async initialize(
		input: PaymentInitializeInput,
	): Promise<PaymentInitializeResult> {
		this.#amounts.set(input.reference, input.amountMinor);
		return {
			authorizationUrl: null,
			providerReference: `MOCK-${input.reference}`,
		};
	}

	setAmount(reference: string, amountMinor: number) {
		this.#amounts.set(reference, amountMinor);
	}

	setStatus(reference: string, status: PaymentVerifyStatus) {
		this.#statuses.set(reference, status);
	}

	async verify(reference: string): Promise<PaymentVerifyResult> {
		return {
			status: this.#statuses.get(reference) ?? "SUCCEEDED",
			amountMinor: this.#amounts.get(reference) ?? 0,
			providerReference: `MOCK-${reference}`,
			channel: "mock",
		};
	}
}

let sharedMock: MockPaymentProvider | null = null;

/** Paystack when a secret is configured, otherwise the shared mock (S-009). */
export function getPaymentProvider(
	env: Record<string, string | undefined> = process.env,
): PaymentProvider {
	const secretKey = env.PAYSTACK_SECRET_KEY;
	if (secretKey) {
		return new PaystackProvider(secretKey);
	}
	sharedMock ??= new MockPaymentProvider();
	return sharedMock;
}

/** Constant-time verification of the `x-paystack-signature` HMAC SHA512. */
export function verifyPaystackSignature(
	rawBody: string,
	signature: string,
	secretKey: string,
): boolean {
	const expected = createHmac("sha512", secretKey)
		.update(rawBody)
		.digest("hex");

	if (!/^[0-9a-f]+$/i.test(signature) || !/^[0-9a-f]+$/i.test(expected)) {
		return false;
	}

	const left = Buffer.from(expected, "hex");
	const right = Buffer.from(signature, "hex");
	return left.length === right.length && timingSafeEqual(left, right);
}

export type PaystackWebhookInput = {
	rawBody: string;
	signature: string;
	secretKey: string;
	/** Test hook; defaults to a Paystack provider built from the secret. */
	provider?: PaymentProvider;
};

export type PaystackWebhookResult = {
	duplicate: boolean;
	state?: (typeof paymentEvents.$inferSelect)["state"];
	saleId?: string | null;
};

type PaystackEventPayload = {
	event?: unknown;
	data?: {
		id?: unknown;
		reference?: unknown;
	};
};

/**
 * Handle a Paystack webhook (S-009): verify the HMAC of the raw body, dedupe
 * by provider event id, and route `charge.success` through the same
 * confirmation path as a direct verification. The payload amount is never
 * trusted: confirmation compares the verified amount with the sale total.
 */
export async function handlePaystackWebhook(
	db: Database,
	input: PaystackWebhookInput,
): Promise<PaystackWebhookResult> {
	if (
		!verifyPaystackSignature(input.rawBody, input.signature, input.secretKey)
	) {
		throw new ServiceError("FORBIDDEN", "Invalid Paystack signature");
	}

	let event: PaystackEventPayload;
	try {
		event = JSON.parse(input.rawBody) as PaystackEventPayload;
	} catch {
		throw new ServiceError("BAD_REQUEST", "Invalid Paystack webhook payload");
	}

	const providerEventId =
		event.data?.id !== undefined && event.data?.id !== null
			? String(event.data.id)
			: "";
	if (!providerEventId) {
		throw new ServiceError("BAD_REQUEST", "Paystack webhook has no event id");
	}

	const eventType = typeof event.event === "string" ? event.event : null;
	const reference =
		typeof event.data?.reference === "string" ? event.data.reference : null;

	const [inserted] = await db
		.insert(paymentEvents)
		.values({
			provider: "PAYSTACK",
			providerEventId,
			eventType,
			payload: event,
		})
		.onConflictDoNothing({
			target: [paymentEvents.provider, paymentEvents.providerEventId],
		})
		.returning();

	if (!inserted) {
		return { duplicate: true };
	}

	const finalize = async (
		state: (typeof paymentEvents.$inferSelect)["state"],
		saleId: string | null,
		error?: string,
	): Promise<PaystackWebhookResult> => {
		await db
			.update(paymentEvents)
			.set({
				state,
				saleId,
				processedAt: new Date(),
				error: error ?? null,
			})
			.where(eq(paymentEvents.id, inserted.id));
		return { duplicate: false, state, saleId };
	};

	if (eventType !== "charge.success" || !reference) {
		return await finalize("IGNORED", null);
	}

	const [sale] = await db
		.select({ id: sales.id })
		.from(sales)
		.where(eq(sales.reference, reference));
	if (!sale) {
		return await finalize("IGNORED", null);
	}

	const provider = input.provider ?? new PaystackProvider(input.secretKey);

	try {
		const result = await confirmOnlinePayment(db, {
			reference,
			providerReference: reference,
			eventId: providerEventId,
			provider,
		});

		const state =
			result.outcome === "CONFIRMED" || result.outcome === "ALREADY_CONFIRMED"
				? "PROCESSED"
				: result.outcome === "IGNORED"
					? "IGNORED"
					: "FAILED";
		return await finalize(state, sale.id);
	} catch (error) {
		return await finalize(
			"FAILED",
			sale.id,
			error instanceof Error ? error.message : "Payment confirmation failed",
		);
	}
}
