import { ArrowUpRight } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { LegalPage } from "@/components/store/legal-page";
import { STORE_INFO } from "@/lib/store-info";

export const metadata: Metadata = {
	title: "Sitemap · Jamcas Boutique",
	description:
		"Every page on the Jamcas Boutique website, grouped: shop, your account, help and policies, and visiting us in Chuka Town.",
};

const groups: {
	title: string;
	links: { href: string; label: string }[];
}[] = [
	{
		title: "Shop",
		links: [
			{ href: "/", label: "Home" },
			{ href: "/shop", label: "Shop every piece" },
			{ href: "/occasions", label: "Shop by occasion" },
		],
	},
	{
		title: "Help & policies",
		links: [
			{ href: "/terms", label: "Terms of service" },
			{ href: "/privacy", label: "Privacy policy" },
			{ href: "/returns", label: "Returns and exchanges" },
			{ href: "/payments", label: "Paying with Paystack" },
			{ href: "/sitemap", label: "Sitemap (this page)" },
			{ href: "/sitemap.xml", label: "Sitemap.xml for search engines" },
		],
	},
	{
		title: "Your account",
		links: [
			{ href: "/cart", label: "Cart" },
			{ href: "/wishlist", label: "Wishlist" },
			{ href: "/account/orders", label: "My purchases" },
			{ href: "/account/reservations", label: "Reservations" },
			{ href: "/account/returns", label: "My returns" },
			{ href: "/account/loyalty", label: "Loyalty" },
			{ href: "/account/measurements", label: "Measurements" },
			{ href: "/account/notifications", label: "Notifications" },
			{ href: "/account/help", label: "Help" },
			{ href: "/login", label: "Sign in" },
		],
	},
	{
		title: "Visit us",
		links: [{ href: "/#visit-us", label: "Visit section on the home page" }],
	},
];

export default function SitemapPage() {
	return (
		<LegalPage
			eyebrow="Jamcas Boutique"
			title="Sitemap"
			description="A human-readable map of this website. Product pages are linked from the shop and occasion pages."
		>
			{groups.map((group) => (
				<section
					key={group.title}
					aria-label={group.title}
					className="space-y-2.5"
				>
					<h2 className="font-serif text-xl font-semibold tracking-tight">
						{group.title}
					</h2>
					<ul className="space-y-1.5">
						{group.links.map(({ href, label }) => (
							<li key={label}>
								{href.startsWith("/") && href !== "/sitemap.xml" ? (
									<Link
										href={href as Route}
										className="text-muted-foreground hover:text-foreground text-sm transition-colors"
									>
										{label}
									</Link>
								) : (
									<a
										href={href}
										className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm transition-colors"
									>
										{label}
										<ArrowUpRight aria-hidden="true" className="size-3.5" />
									</a>
								)}
							</li>
						))}
						{group.title === "Visit us" ? (
							<li>
								<a
									href={STORE_INFO.mapsUrl}
									target="_blank"
									rel="noreferrer"
									className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm transition-colors"
								>
									Open our Chuka Town shop in Google Maps
									<ArrowUpRight aria-hidden="true" className="size-3.5" />
								</a>
							</li>
						) : null}
					</ul>
				</section>
			))}
		</LegalPage>
	);
}
