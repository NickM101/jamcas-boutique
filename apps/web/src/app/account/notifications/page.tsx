import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { NotificationsAccount } from "@/features/notifications/notifications-account";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

export default async function AccountNotificationsPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/account/notifications"));
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">Notifications</h1>
				<p className="text-muted-foreground text-sm">
					Updates about your reservations, orders, payments and appointments.
				</p>
			</div>
			<NotificationsAccount />
		</div>
	);
}
