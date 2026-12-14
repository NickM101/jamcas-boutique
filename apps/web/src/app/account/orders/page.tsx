import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AccountOrders } from "@/features/checkout/account-orders";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

export default async function AccountOrdersPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/account/orders"));
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My orders</h1>
				<p className="text-muted-foreground text-sm">
					Online purchases and their payment status. Open an order to pay,
					cancel, or see collection details.
				</p>
			</div>
			<AccountOrders />
		</div>
	);
}
