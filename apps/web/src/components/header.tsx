"use client";
import Link from "next/link";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

export default function Header() {
	const links = [
		{ to: "/", label: "Home" },
		{ to: "/occasions", label: "Occasions" },
		{ to: "/dashboard", label: "Dashboard" },
	] as const;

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
					<ModeToggle />
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
