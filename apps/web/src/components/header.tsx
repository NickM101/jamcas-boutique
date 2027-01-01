"use client";

import {
	NavigationMenu,
	NavigationMenuContent,
	NavigationMenuItem,
	NavigationMenuLink,
	NavigationMenuList,
	NavigationMenuTrigger,
} from "@jamcas-boutique/ui/components/navigation-menu";
import {
	ChevronRight,
	Heart,
	Menu,
	Search,
	ShoppingBag,
	X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useCart } from "@/features/checkout/cart-context";
import { useWishlist } from "@/features/wishlist/wishlist-context";
import { formatKes } from "@/lib/money";

import { ModeToggle } from "./mode-toggle";
import { NavbarFilters } from "./navbar-filters";
import { SeasonalBanner } from "./seasonal-banner";
import UserMenu from "./user-menu";

type NavLink = { label: string; href: Route };
type NavEntry =
	| ({ kind: "link" } & NavLink)
	| { kind: "group"; label: string; items: NavLink[] };

/** Second-navbar structure. Category links use the catalogue taxonomy slugs. */
const storeNav: NavEntry[] = [
	{ kind: "link", label: "Shop", href: "/shop" },
	{ kind: "link", label: "New Arrivals", href: "/shop?sort=newest" as Route },
	{ kind: "link", label: "Dresses", href: "/shop?category=dresses" as Route },
	{
		kind: "group",
		label: "Clothing",
		items: [
			{ label: "Tops & Blouses", href: "/shop?category=tops" as Route },
			{ label: "Trousers & Skirts", href: "/shop?category=bottoms" as Route },
			{
				label: "Jackets & Knitwear",
				href: "/shop?category=jackets-knitwear" as Route,
			},
		],
	},
	{
		kind: "group",
		label: "Occasion",
		items: [
			{ label: "Work & Office", href: "/shop?occasion=office" as Route },
			{ label: "Weddings & Events", href: "/shop?occasion=wedding" as Route },
			{ label: "Casual & Weekend", href: "/shop?occasion=casual" as Route },
		],
	},
	{
		kind: "group",
		label: "Accessories",
		items: [
			{
				label: "Handbags & Clutches",
				href: "/shop?category=handbags-clutches" as Route,
			},
			{ label: "Earrings", href: "/shop?category=earrings" as Route },
			{
				label: "Necklaces & Bracelets",
				href: "/shop?category=necklaces-bracelets" as Route,
			},
			{
				label: "Scarves & Shawls",
				href: "/shop?category=scarves-shawls" as Route,
			},
			{ label: "Belts", href: "/shop?category=belts" as Route },
			{
				label: "Hats, Fascinators & Hair",
				href: "/shop?category=hats-fascinators-hair" as Route,
			},
		],
	},
	{ kind: "link", label: "Shoes", href: "/shop?category=shoes" as Route },
];

const topLevelLink =
	"h-10 flex-row items-center rounded-full p-0 px-3.5 text-sm font-semibold text-muted-foreground hover:bg-primary/10 hover:text-primary data-active:bg-primary/10 data-active:text-primary";

function linkIsActive(href: string, pathname: string) {
	if (href === "/") return pathname === "/";
	if (href === "/shop") {
		return pathname.startsWith("/shop") || pathname.startsWith("/products");
	}
	if (href.startsWith("/occasions")) return pathname.startsWith("/occasions");
	return false;
}

export default function Header() {
	const { itemCount, hydrated, subtotalMinor } = useCart();
	const { count: wishlistCount, hydrated: wishlistHydrated } = useWishlist();
	const pathname = usePathname();
	const router = useRouter();
	const [mobileOpen, setMobileOpen] = useState(false);
	const [searchValue, setSearchValue] = useState("");
	const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const term = searchValue.trim();
		const href = term ? `/shop?search=${encodeURIComponent(term)}` : "/shop";
		router.push(href as Route);
		setMobileOpen(false);
	};
	// The shop category bar is hidden on account pages, where the account
	// column owns the navigation.
	const onAccountPage = pathname.startsWith("/account");
	const showCartTotal = hydrated && itemCount > 0;
	const bagLabel = showCartTotal
		? `Cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}, ${formatKes(subtotalMinor)}`
		: "Cart";

	return (
		<header className="site-header bg-background/95 sticky top-0 z-40 border-b backdrop-blur">
			<SeasonalBanner />
			<div className="mx-auto w-full max-w-[1600px] px-3 sm:px-6">
				<div className="flex flex-wrap items-center gap-x-2 gap-y-2 py-2.5 sm:gap-x-5 sm:py-3.5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)]">
					<button
						type="button"
						aria-label={mobileOpen ? "Close menu" : "Open menu"}
						aria-expanded={mobileOpen}
						aria-controls="shop-navigation"
						onClick={() => setMobileOpen((open) => !open)}
						className="nav-icon lg:hidden"
					>
						{mobileOpen ? (
							<X aria-hidden="true" className="size-5" />
						) : (
							<Menu aria-hidden="true" className="size-5" />
						)}
					</button>
					<Link href="/" className="flex shrink-0 flex-col leading-none">
						<span className="text-primary font-serif text-[26px] font-semibold tracking-[0.15em] uppercase sm:text-[32px]">
							Jamcas
						</span>
						<span className="text-muted-foreground mt-1 text-[9px] font-semibold tracking-[0.3em] uppercase sm:text-[10px]">
							Boutique · Chuka
						</span>
					</Link>
					<search className="order-last mx-auto w-full max-w-xl min-w-0 basis-full lg:order-none lg:mx-0 lg:max-w-none">
						<form
							onSubmit={submitSearch}
							className="header-search flex min-h-11 items-center"
						>
							<label htmlFor="header-search" className="sr-only">
								Search the collection
							</label>
							<Search
								aria-hidden="true"
								className="text-muted-foreground ml-3 size-4 shrink-0"
							/>
							<input
								id="header-search"
								type="search"
								value={searchValue}
								onChange={(event) => setSearchValue(event.target.value)}
								placeholder="Search dresses, styles, occasions…"
								className="placeholder:text-muted-foreground h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
							/>
							<button
								type="submit"
								aria-label="Search"
								className="nav-search-button"
							>
								<Search aria-hidden="true" className="size-4 sm:hidden" />
								<span className="hidden sm:inline">Search</span>
							</button>
						</form>
					</search>
					<div className="ml-auto flex shrink-0 items-center gap-0 sm:gap-1">
						<Link
							href="/wishlist"
							aria-label={
								wishlistHydrated && wishlistCount > 0
									? `Wishlist, ${wishlistCount} saved`
									: "Wishlist"
							}
							title="Wishlist"
							className="nav-icon relative"
						>
							<Heart aria-hidden="true" className="size-5" />
							{wishlistHydrated && wishlistCount > 0 && (
								<span className="bg-primary text-primary-foreground absolute -top-0.5 -right-0.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold">
									{wishlistCount > 99 ? "99+" : wishlistCount}
								</span>
							)}
						</Link>
						<Link
							href="/cart"
							aria-label={bagLabel}
							title={bagLabel}
							data-cart-target
							className="nav-icon relative gap-1.5 px-2.5"
						>
							<span className="relative inline-flex">
								<ShoppingBag aria-hidden="true" className="size-5" />
								{showCartTotal && (
									<span
										key={itemCount}
										className="bg-primary text-primary-foreground animate-bag-pop absolute -top-0.5 -right-0.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
									>
										{itemCount > 99 ? "99+" : itemCount}
									</span>
								)}
							</span>
							{showCartTotal && (
								<span
									data-testid="navbar-cart-total"
									className="hidden text-xs font-semibold whitespace-nowrap tabular-nums sm:inline"
								>
									{formatKes(subtotalMinor)}
								</span>
							)}
						</Link>
						<ModeToggle className="nav-icon hidden sm:inline-flex" />
						<UserMenu />
					</div>
				</div>
			</div>
			{!onAccountPage && (
				<nav
					aria-label="Shop"
					data-testid="shop-category-nav"
					className="hidden border-t lg:block"
				>
					<div className="mx-auto flex w-full max-w-[1600px] justify-center px-4 py-1.5">
						<NavigationMenu>
							<NavigationMenuList>
								{storeNav.map((entry) =>
									entry.kind === "link" ? (
										<NavigationMenuItem key={entry.label}>
											<NavigationMenuLink
												render={<Link href={entry.href} />}
												aria-current={
													linkIsActive(entry.href, pathname)
														? "page"
														: undefined
												}
												className={topLevelLink}
											>
												{entry.label}
											</NavigationMenuLink>
										</NavigationMenuItem>
									) : (
										<NavigationMenuItem key={entry.label}>
											<NavigationMenuTrigger>
												{entry.label}
											</NavigationMenuTrigger>
											<NavigationMenuContent>
												<ul className="w-60 p-1">
													{entry.items.map((item) => (
														<li key={item.label}>
															<NavigationMenuLink
																render={<Link href={item.href} />}
																className="text-muted-foreground hover:text-foreground text-sm font-medium"
															>
																{item.label}
															</NavigationMenuLink>
														</li>
													))}
												</ul>
											</NavigationMenuContent>
										</NavigationMenuItem>
									),
								)}
							</NavigationMenuList>
						</NavigationMenu>
					</div>
				</nav>
			)}
			<nav
				id="shop-navigation"
				aria-label="Shop"
				className={`${mobileOpen ? "block" : "hidden"} border-t lg:hidden`}
			>
				<div className="mx-auto w-full max-w-[1600px] px-3 py-2">
					{storeNav.map((entry) =>
						entry.kind === "link" ? (
							<Link
								key={entry.label}
								href={entry.href}
								aria-current={
									linkIsActive(entry.href, pathname) ? "page" : undefined
								}
								onClick={() => setMobileOpen(false)}
								className={`hover:bg-secondary flex min-h-12 items-center justify-between rounded-xl px-3 text-base font-semibold ${
									linkIsActive(entry.href, pathname)
										? "text-primary bg-primary/8"
										: "text-foreground"
								}`}
							>
								{entry.label}
								<ChevronRight
									aria-hidden="true"
									className="text-muted-foreground size-4"
								/>
							</Link>
						) : (
							<details key={entry.label} className="group border-t">
								<summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
									{entry.label}
									<ChevronRight
										aria-hidden="true"
										className="text-muted-foreground size-4 transition-transform group-open:rotate-90"
									/>
								</summary>
								<div className="pb-1">
									{entry.items.map((item) => (
										<Link
											key={item.label}
											href={item.href}
											onClick={() => setMobileOpen(false)}
											className="text-muted-foreground hover:bg-secondary hover:text-foreground flex min-h-10 items-center rounded-xl px-6 text-sm font-medium"
										>
											{item.label}
										</Link>
									))}
								</div>
							</details>
						),
					)}

					<details className="group border-t">
						<summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
							Filters
							<ChevronRight
								aria-hidden="true"
								className="text-muted-foreground size-4 transition-transform group-open:rotate-90"
							/>
						</summary>
						<NavbarFilters onApplied={() => setMobileOpen(false)} />
					</details>

					<div className="mt-2 flex items-center justify-between border-t px-2 pt-3 pb-1">
						<span className="text-muted-foreground text-sm font-medium">
							Theme
						</span>
						<ModeToggle className="nav-icon" />
					</div>
				</div>
			</nav>
		</header>
	);
}
