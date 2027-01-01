import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { CheckoutConfirmation } from "@/features/checkout/checkout-confirmation";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

export default async function CheckoutConfirmationPage({
	params,
}: {
	params: Promise<{ reference: string }>;
}) {
	const { reference } = await params;

	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath(`/checkout/${reference}`));
	}

	return (
		<main className="mx-auto w-full max-w-6xl px-4 py-6 lg:py-10">
			<CheckoutConfirmation reference={reference} />
		</main>
	);
}
