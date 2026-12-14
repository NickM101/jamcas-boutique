import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { MeasurementsAccount } from "@/features/measurements/measurements-account";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

export default async function AccountMeasurementsPage() {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/account/measurements"));
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My measurements</h1>
				<p className="text-muted-foreground text-sm">
					Dated snapshots for fittings and online orders, plus your
					personalisation and privacy settings.
				</p>
			</div>
			<MeasurementsAccount />
		</div>
	);
}
