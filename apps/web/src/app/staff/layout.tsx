import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";

/**
 * Staff route gate. Authentication is checked here; role and branch
 * authorization is enforced by the API for every staff procedure.
 */
export default async function StaffLayout({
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
		redirect(signInPath("/staff"));
	}

	return (
		<div className="mx-auto w-full max-w-6xl px-4 py-6">
			<header className="mb-6 space-y-3">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
						Staff workspace
					</p>
					<p className="text-muted-foreground text-xs">
						Signed in as {session.user.name}
					</p>
				</div>
				<nav aria-label="Staff sections" className="flex flex-wrap gap-2">
					<Link
						href="/staff/inventory"
						className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
					>
						Inventory
					</Link>
					<Link
						href="/staff/transfers"
						className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
					>
						Transfers
					</Link>
					<Link
						href="/staff/sales"
						className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
					>
						Sales
					</Link>
					<Link
						href="/staff/returns"
						className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
					>
						Returns
					</Link>
					<Link
						href="/staff/admin"
						className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
					>
						Admin
					</Link>
				</nav>
			</header>
			{children}
		</div>
	);
}
