"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

type AccountNavItem = {
	label: string;
	href: Route;
	external?: boolean;
};

/**
 * Account sections as a single vertical column mirroring the header user
 * menu: greeting first, then every section, then sign out. There is no
 * address book or saved-cards feature yet, so those entries are
 * deliberately absent rather than dead links. Help leads to the account
 * help page (contact options, quick links and FAQs).
 */
const ACCOUNT_NAV_ITEMS: AccountNavItem[] = [
	{ label: "My account", href: "/account" },
	{ label: "My purchases", href: "/account/orders" },
	{ label: "Returns", href: "/account/returns" },
	{ label: "My reservations", href: "/account/reservations" },
	{ label: "My measurements", href: "/account/measurements" },
	{ label: "Loyalty points", href: "/account/loyalty" },
	{ label: "Notifications", href: "/account/notifications" },
	{ label: "Help", href: "/account/help" },
	{ label: "Wishlist", href: "/wishlist" },
];

function isActive(href: string, pathname: string | null): boolean {
	if (!pathname || href.startsWith("http")) {
		return false;
	}
	if (href === "/account") {
		return pathname === "/account";
	}
	return pathname === href || pathname.startsWith(`${href}/`);
}

const itemClass =
	"hover:text-primary focus-visible:ring-ring inline-flex min-h-11 items-center text-sm font-semibold tracking-wide uppercase transition-colors focus-visible:ring-2 focus-visible:outline-none";

const activeItemClass = "text-primary underline underline-offset-4";

export function AccountNav({ userName }: { userName: string }) {
	const pathname = usePathname();
	const router = useRouter();

	return (
		<div className="space-y-10">
			<p className="text-lg font-bold tracking-wide uppercase">
				Hello {userName}
			</p>
			<nav aria-label="Account">
				<ul className="flex flex-col items-start gap-1">
					{ACCOUNT_NAV_ITEMS.map((item) => {
						const active = isActive(item.href, pathname);
						const className = active
							? `${itemClass} ${activeItemClass}`
							: `${itemClass} text-foreground`;
						return (
							<li key={item.label}>
								{item.external ? (
									<a
										href={item.href}
										target="_blank"
										rel="noreferrer"
										className={className}
									>
										{item.label}
									</a>
								) : (
									<Link
										href={item.href}
										aria-current={active ? "page" : undefined}
										className={className}
									>
										{item.label}
									</Link>
								)}
							</li>
						);
					})}
					<li>
						<button
							type="button"
							onClick={() => {
								authClient.signOut({
									fetchOptions: {
										onSuccess: () => {
											router.push("/");
										},
									},
								});
							}}
							className={`${itemClass} text-foreground cursor-pointer text-left`}
						>
							Sign out
						</button>
					</li>
				</ul>
			</nav>
		</div>
	);
}
