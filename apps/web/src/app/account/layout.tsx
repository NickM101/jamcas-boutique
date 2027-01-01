import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

import { AccountNav } from "./account-nav";

/**
 * Account route gate and shell. Authentication is checked here for every
 * account page; the API remains authoritative for each procedure.
 *
 * The account sections sit in a left column beside the page content on
 * large screens, and in the same column above the content on smaller
 * screens.
 */
export default async function AccountLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await authClient.getSession({
		fetchOptions: {
			headers: await headers(),
			throw: true,
		},
	});

	if (!session?.user) {
		redirect(signInPath("/account"));
	}

	return (
		<div className="mx-auto grid w-full max-w-[1600px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-20 lg:py-10">
			<aside className="min-w-0 lg:sticky lg:top-28 lg:self-start">
				<AccountNav userName={session.user.name} />
			</aside>
			<main className="min-w-0">{children}</main>
		</div>
	);
}
