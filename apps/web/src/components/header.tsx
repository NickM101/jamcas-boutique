"use client";
import { House, LayoutDashboard, ShoppingBag, Sparkles } from "lucide-react";
import Link from "next/link";

import { useCart } from "@/features/checkout/cart-context";
import { NotificationBell } from "@/features/notifications/notification-bell";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

export default function Header() {
	const { itemCount, hydrated } = useCart();
	const links = [
		{ to: "/", label: "Home", icon: House },
		{ to: "/occasions", label: "Occasions", icon: Sparkles },
		{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
	] as const;
	const bagLabel =
		hydrated && itemCount > 0
			? `Bag, ${itemCount} ${itemCount === 1 ? "item" : "items"}`
			: "Bag";

	return (
		<header className="sticky top-0 z-40">
			<p className="bg-primary text-primary-foreground px-4 py-2 text-center text-[15px] leading-snug">
				Free fitting at either Chuka branch · Collect in shop · Pay with M-Pesa
				or at the shop
			</p>
			<div className="bg-background/95 supports-backdrop-filter:bg-background/85 border-b backdrop-blur">
				<div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:py-3">
					<div className="flex items-center gap-6">
						<Link
							href="/"
							className="focus-visible:ring-ring group flex flex-col leading-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
						>
							<span className="font-serif text-[26px] font-semibold tracking-tight">
								Jamcas
							</span>
							<span className="text-muted-foreground mt-1 text-[11px] font-semibold tracking-[0.28em] uppercase">
								Boutique · Chuka
							</span>
						</Link>
						<nav
							aria-label="Main"
							className="hidden lg:flex lg:items-center lg:gap-1"
						>
							{links.map(({ to, label, icon: Icon }) => (
								<Link
									key={to}
									href={to}
									className="hover:bg-secondary focus-visible:ring-ring inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-base font-medium focus-visible:ring-2 focus-visible:outline-none"
								>
									<Icon aria-hidden="true" className="size-5" />
									{label}
								</Link>
							))}
						</nav>
					</div>
					<div className="flex items-center gap-1 sm:gap-2">
						<Link
							href="/cart"
							aria-label={bagLabel}
							className="hover:bg-secondary focus-visible:ring-ring relative inline-flex min-h-12 items-center gap-2 rounded-full px-3 text-base font-medium focus-visible:ring-2 focus-visible:outline-none sm:px-4"
						>
							<ShoppingBag aria-hidden="true" className="size-5" />
							<span className="hidden sm:inline">Bag</span>
							{hydrated && itemCount > 0 ? (
								<span
									aria-hidden="true"
									className="bg-primary text-primary-foreground inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-[13px] font-bold tabular-nums"
								>
									{itemCount > 99 ? "99+" : itemCount}
								</span>
							) : null}
						</Link>
						<NotificationBell />
						<span className="hidden md:inline-flex">
							<ModeToggle />
						</span>
						<UserMenu />
					</div>
				</div>
			</div>
		</header>
	);
}
