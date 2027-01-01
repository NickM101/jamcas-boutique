import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Header from "./header";

const { useCart, useWishlist, pathname } = vi.hoisted(() => ({
	useCart: vi.fn(),
	useWishlist: vi.fn(),
	pathname: { current: "/" },
}));

vi.mock("@/features/checkout/cart-context", () => ({ useCart }));

vi.mock("@/features/wishlist/wishlist-context", () => ({ useWishlist }));

vi.mock("next/navigation", () => ({
	usePathname: () => pathname.current,
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...props
	}: { href: unknown; children: ReactNode } & Record<string, unknown>) => (
		<a href={typeof href === "string" ? href : "#"} {...props}>
			{children}
		</a>
	),
}));

vi.mock("@jamcas-boutique/ui/components/navigation-menu", () => ({
	NavigationMenu: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	NavigationMenuList: ({ children }: { children: ReactNode }) => (
		<ul>{children}</ul>
	),
	NavigationMenuItem: ({ children }: { children: ReactNode }) => (
		<li>{children}</li>
	),
	NavigationMenuTrigger: ({ children }: { children: ReactNode }) => (
		<button type="button">{children}</button>
	),
	NavigationMenuContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	NavigationMenuLink: ({ children }: { children: ReactNode }) => (
		<span>{children}</span>
	),
}));

vi.mock("./user-menu", () => ({ default: () => null }));

vi.mock("./mode-toggle", () => ({ ModeToggle: () => null }));

vi.mock("./navbar-filters", () => ({ NavbarFilters: () => null }));

vi.mock("./seasonal-banner", () => ({ SeasonalBanner: () => null }));

describe("Header cart", () => {
	beforeEach(() => {
		useWishlist.mockReturnValue({ count: 0, hydrated: true });
		useCart.mockReturnValue({ itemCount: 0, hydrated: true, subtotalMinor: 0 });
		pathname.current = "/";
	});

	it("shows the shop category nav outside account pages", () => {
		render(<Header />);

		expect(screen.getByTestId("shop-category-nav")).toBeInTheDocument();
	});

	it("hides the shop category nav on account pages", () => {
		pathname.current = "/account/orders";

		render(<Header />);

		expect(screen.queryByTestId("shop-category-nav")).not.toBeInTheDocument();
	});

	it("shows the cart total next to the bag icon when the bag has items", () => {
		useCart.mockReturnValue({
			itemCount: 2,
			hydrated: true,
			subtotalMinor: 1_700_000,
		});

		render(<Header />);

		expect(screen.getByTestId("navbar-cart-total")).toHaveTextContent(
			"KES 17,000",
		);
		expect(
			screen.getByRole("link", { name: "Cart, 2 items, KES 17,000" }),
		).toHaveAttribute("href", "/cart");
	});

	it("uses the singular label for a single item", () => {
		useCart.mockReturnValue({
			itemCount: 1,
			hydrated: true,
			subtotalMinor: 850_000,
		});

		render(<Header />);

		expect(
			screen.getByRole("link", { name: "Cart, 1 item, KES 8,500" }),
		).toBeInTheDocument();
		expect(screen.getByTestId("navbar-cart-total")).toHaveTextContent(
			"KES 8,500",
		);
	});

	it("shows no total when the bag is empty", () => {
		useCart.mockReturnValue({
			itemCount: 0,
			hydrated: true,
			subtotalMinor: 0,
		});

		render(<Header />);

		expect(screen.queryByTestId("navbar-cart-total")).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Cart" })).toHaveAttribute(
			"href",
			"/cart",
		);
	});

	it("shows no total before the stored bag has hydrated", () => {
		useCart.mockReturnValue({
			itemCount: 2,
			hydrated: false,
			subtotalMinor: 1_700_000,
		});

		render(<Header />);

		expect(screen.queryByTestId("navbar-cart-total")).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Cart" })).toBeInTheDocument();
	});
});
