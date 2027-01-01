"use client";

import {
	ArrowUpRight,
	Clock,
	CreditCard,
	MapPin,
	MessageCircle,
	Phone,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { STORE_INFO } from "@/lib/store-info";

const linkClass =
	"text-muted-foreground hover:text-foreground text-sm transition-colors focus-visible:ring-ring rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2";

const shopLinks = [
	{ href: "/shop", label: "All pieces" },
	{ href: "/shop?sort=newest", label: "New arrivals" },
	{ href: "/shop?sort=popular", label: "Top sellers" },
	{ href: "/shop?sort=price-asc", label: "Budget friendly" },
	{ href: "/occasions", label: "Shop by occasion" },
] as const;

const accountLinks = [
	{ href: "/wishlist", label: "Wishlist" },
	{ href: "/cart", label: "Cart" },
	{ href: "/account/orders", label: "My purchases" },
	{ href: "/account/reservations", label: "Reservations" },
	{ href: "/account/returns", label: "My returns" },
	{ href: "/account/loyalty", label: "Loyalty" },
] as const;

const helpLinks = [
	{ href: "/terms", label: "Terms of service" },
	{ href: "/privacy", label: "Privacy policy" },
	{ href: "/returns", label: "Returns & exchanges" },
	{ href: "/payments", label: "Paystack payments" },
	{ href: "/sitemap", label: "Sitemap" },
] as const;

const socialLinks = [
	{ href: "https://instagram.com/jamcasboutique", label: "Instagram" },
	{ href: "https://tiktok.com/@jamcasboutique", label: "TikTok" },
	{ href: "https://facebook.com/jamcasboutique", label: "Facebook" },
] as const;

export function SiteFooter() {
	const pathname = usePathname();

	if (pathname.startsWith("/staff")) {
		return null;
	}

	return (
		<footer id="site-footer" className="bg-secondary/50 mt-8 border-t">
			<div className="border-b px-4 py-10 text-center">
				<Link
					href="/"
					className="focus-visible:ring-ring inline-block rounded-sm focus-visible:ring-2 focus-visible:outline-none"
				>
					<span className="font-serif text-4xl font-semibold tracking-[0.32em] uppercase sm:text-5xl md:text-6xl">
						Jamcas
					</span>
				</Link>
				<p className="text-muted-foreground mt-3 text-[10px] font-semibold tracking-[0.3em] uppercase">
					Boutique · Chuka
				</p>
				<p className="text-muted-foreground mx-auto mt-2 max-w-md text-xs leading-relaxed">
					{STORE_INFO.shortAddress}, Kenya
				</p>
				<div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1">
					{socialLinks.map(({ href, label }) => (
						<a
							key={label}
							href={href}
							target="_blank"
							rel="noreferrer"
							className="text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 text-xs font-medium transition-colors"
						>
							{label}
							<ArrowUpRight aria-hidden="true" className="size-3" />
						</a>
					))}
				</div>
			</div>

			<div className="mx-auto grid w-full max-w-[1200px] justify-items-center gap-9 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
				<nav aria-label="Shop" className="space-y-2.5">
					<p className="text-xs font-semibold tracking-[0.18em] uppercase">
						Shop
					</p>
					<ul className="space-y-1.5">
						{shopLinks.map(({ href, label }) => (
							<li key={label}>
								<Link href={href as Route} className={linkClass}>
									{label}
								</Link>
							</li>
						))}
					</ul>
				</nav>

				<nav aria-label="Your account" className="space-y-2.5">
					<p className="text-xs font-semibold tracking-[0.18em] uppercase">
						Your account
					</p>
					<ul className="space-y-1.5">
						{accountLinks.map(({ href, label }) => (
							<li key={label}>
								<Link href={href as Route} className={linkClass}>
									{label}
								</Link>
							</li>
						))}
					</ul>
				</nav>

				<nav aria-label="Help and policies" className="space-y-2.5">
					<p className="text-xs font-semibold tracking-[0.18em] uppercase">
						Help & policies
					</p>
					<ul className="space-y-1.5">
						{helpLinks.map(({ href, label }) => (
							<li key={label}>
								<Link href={href as Route} className={linkClass}>
									{label}
								</Link>
							</li>
						))}
					</ul>
				</nav>

				<div id="visit" className="scroll-mt-28 space-y-2.5">
					<p className="text-xs font-semibold tracking-[0.18em] uppercase">
						Visit us
					</p>
					<ul className="space-y-2.5">
						<li className="text-muted-foreground flex items-start gap-1.5 text-xs leading-relaxed">
							<MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
							<span>
								{STORE_INFO.addressLines.map((line) => (
									<span key={line} className="block">
										{line}
									</span>
								))}
							</span>
						</li>
						<li className="text-muted-foreground flex items-start gap-1.5 text-xs leading-relaxed">
							<Clock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
							<span>
								<span className="block">{STORE_INFO.hours}</span>
								<span className="block">{STORE_INFO.closed}</span>
							</span>
						</li>
						<li>
							<a
								href={STORE_INFO.phoneHref}
								className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs transition-colors"
							>
								<Phone aria-hidden="true" className="size-3.5" />
								{STORE_INFO.phone}
							</a>
						</li>
						<li>
							<a
								href={STORE_INFO.whatsappUrl}
								target="_blank"
								rel="noreferrer"
								className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs transition-colors"
							>
								<MessageCircle aria-hidden="true" className="size-3.5" />
								Message us on WhatsApp
							</a>
						</li>
						<li>
							<a
								href={STORE_INFO.mapsUrl}
								target="_blank"
								rel="noreferrer"
								className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs font-medium transition-colors"
							>
								Open in Google Maps
								<ArrowUpRight aria-hidden="true" className="size-3" />
							</a>
						</li>
					</ul>
				</div>
			</div>

			<div className="border-t">
				<div className="text-muted-foreground mx-auto flex w-full max-w-[1600px] flex-col items-center justify-between gap-2 px-4 py-4 text-xs sm:flex-row">
					<p>
						© {new Date().getFullYear()} Jamcas Boutique · Chuka Town, Kenya
					</p>
					<Link
						href="/payments"
						className="hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
					>
						<CreditCard aria-hidden="true" className="size-3.5" />
						Payments by Paystack
					</Link>
					<a
						href="https://nickmunene.dev"
						target="_blank"
						rel="noreferrer"
						className="hover:text-foreground inline-flex items-center gap-1 transition-colors"
					>
						Developed by nickmunene.dev
						<ArrowUpRight aria-hidden="true" className="size-3" />
					</a>
				</div>
			</div>
		</footer>
	);
}
