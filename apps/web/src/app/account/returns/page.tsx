import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AccountReturns } from "@/features/returns/account-returns";
import { authClient } from "@/lib/auth-client";

export default async function AccountReturnsPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect("/login");
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My returns</h1>
				<p className="text-muted-foreground text-sm">
					Return and exchange requests for your completed orders, their refunds
					and status history.
				</p>
			</div>
			<AccountReturns />
		</div>
	);
}
