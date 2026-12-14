import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { LoyaltyAccount } from "@/features/loyalty/loyalty-account";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

export default async function AccountLoyaltyPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/account/loyalty"));
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My loyalty points</h1>
				<p className="text-muted-foreground text-sm">
					Your points balance, how earning and redemption work, and every ledger
					entry.
				</p>
			</div>
			<LoyaltyAccount />
		</div>
	);
}
