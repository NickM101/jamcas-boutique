import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AccountReservations } from "@/features/reservations/account-reservations";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

export default async function AccountReservationsPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/account/reservations"));
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My reservations</h1>
				<p className="text-muted-foreground text-sm">
					Fitting appointments you have booked. Cancel one to release the held
					items.
				</p>
			</div>
			<AccountReservations />
		</div>
	);
}
