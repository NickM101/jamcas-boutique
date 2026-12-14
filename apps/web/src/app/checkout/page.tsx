import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { CheckoutScreen } from "@/features/checkout/checkout-screen";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CheckoutPage({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const params = await searchParams;
	const reference =
		typeof params.reference === "string" ? params.reference : undefined;

	// Payment provider callback: Paystack returns the reference in the query.
	if (reference) {
		redirect(`/checkout/${reference}` as Route);
	}

	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/checkout"));
	}

	return (
		<main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">Checkout</h1>
				<p className="text-muted-foreground text-sm">
					Confirm your details and collection branch. Stock is held while you
					pay.
				</p>
			</div>
			<CheckoutScreen defaultName={session.user.name} />
		</main>
	);
}
