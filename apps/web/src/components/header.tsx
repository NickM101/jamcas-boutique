"use client";
import Link from "next/link";

import { useCart } from "@/features/checkout/cart-context";
import { NotificationBell } from "@/features/notifications/notification-bell";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

export default function Header() {
	const { itemCount, hydrated } = useCart();
	const links = [
		{ to: "/", label: "Home" },
		{ to: "/occasions", label: "Occasions" },
		{ to: "/dashboard", label: "Dashboard" },
	] as const;
	const bagLabel =
		hydrated && itemCount > 0
			? `Bag, ${itemCount} ${itemCount === 1 ? "item" : "items"}`
			: "Bag";

	return (
		<header className="bg-background/95 supports-backdrop-filter:bg-background/80 sticky top-0 z-40 border-b backdrop-blur">
			<div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-1">
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
					<Link
						href="/"
						className="focus-visible:ring-ring text-base font-semibold tracking-tight focus-visible:ring-2 focus-visible:outline-none"
					>
						Jamcas Boutique
					</Link>
					<nav aria-label="Main" className="flex items-center gap-1 text-sm">
						{links.map(({ to, label }) => (
							<Link
								key={to}
								href={to}
								className="hover:bg-muted focus-visible:ring-ring inline-flex min-h-11 items-center px-3 focus-visible:ring-2 focus-visible:outline-none sm:min-h-9"
							>
								{label}
							</Link>
						))}
					</nav>
				</div>
				<div className="flex items-center gap-2">
					<Link
						href="/cart"
						aria-label={bagLabel}
						className="hover:bg-muted focus-visible:ring-ring relative inline-flex min-h-11 items-center gap-1 px-3 text-sm focus-visible:ring-2 focus-visible:outline-none sm:min-h-9"
					>
						Bag
						{hydrated && itemCount > 0 ? (
							<span
								aria-hidden="true"
								className="bg-primary text-primary-foreground inline-flex min-w-5 items-center justify-center px-1 text-[11px] font-semibold"
							>
								{itemCount > 99 ? "99+" : itemCount}
							</span>
						) : null}
					</Link>
					<NotificationBell />
					<ModeToggle />
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
