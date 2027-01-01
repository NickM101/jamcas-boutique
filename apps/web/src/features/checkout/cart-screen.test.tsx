import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WishlistProvider } from "@/features/wishlist/wishlist-context";

import { CART_STORAGE_KEY, CartProvider } from "./cart-context";
import { CartScreen } from "./cart-screen";

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession },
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

const dress = {
	variantId: "v1",
	quantity: 2,
	productName: "Aurora Maxi Dress",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	unitPriceMinor: 850_000,
	slug: "aurora-maxi-dress",
	imageUrl: "https://example.com/aurora.jpg",
	imageAlt: "Emerald maxi dress",
};

function renderCart() {
	return render(
		<CartProvider>
			<WishlistProvider>
				<CartScreen />
			</WishlistProvider>
		</CartProvider>,
	);
}

describe("CartScreen", () => {
	beforeEach(() => {
		localStorage.clear();
		useSession.mockReturnValue({ data: null, isPending: false });
	});

	it("shows the empty state", () => {
		renderCart();

		expect(screen.getByText("Your bag is empty")).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: /Shopping bag/ }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Browse the shop" }),
		).toHaveAttribute("href", "/");
	});

	it("renders bag lines, quantities and the subtotal", () => {
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));

		renderCart();

		expect(
			screen.getByRole("heading", { name: "Shopping bag (2)" }),
		).toBeInTheDocument();
		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(screen.getByText("2 items in your bag")).toBeInTheDocument();
		expect(screen.getAllByText(/17,000/).length).toBeGreaterThan(0);
		expect(screen.getByRole("link", { name: /checkout/i })).toHaveAttribute(
			"href",
			"/checkout",
		);
	});

	it("links the photo and name to the product page", () => {
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));

		renderCart();

		expect(
			screen.getByRole("link", { name: "View Aurora Maxi Dress" }),
		).toHaveAttribute("href", "/products/aurora-maxi-dress");
		expect(
			screen.getByRole("img", { name: "Emerald maxi dress" }),
		).toHaveAttribute("src", "https://example.com/aurora.jpg");
	});

	it("renders a placeholder for older bag lines without an image or slug", () => {
		const legacy = {
			variantId: dress.variantId,
			quantity: dress.quantity,
			productName: dress.productName,
			sku: dress.sku,
			size: dress.size,
			colour: dress.colour,
			unitPriceMinor: dress.unitPriceMinor,
		};
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([legacy]));

		renderCart();

		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(
			screen.getByRole("img", { name: "Aurora Maxi Dress image coming soon" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /wishlist/i }),
		).not.toBeInTheDocument();
	});

	it("offers sign-in to signed-out customers", () => {
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		expect(
			screen.getByText("Enjoy a faster shopping experience"),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
			"href",
			"/login?redirect=%2Fcart",
		);
	});

	it("hides the sign-in prompt once signed in", () => {
		useSession.mockReturnValue({
			data: { user: { id: "u1" } },
			isPending: false,
		});
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		expect(
			screen.queryByText("Enjoy a faster shopping experience"),
		).not.toBeInTheDocument();
	});

	it("saves a bag line to the wishlist from its heart", async () => {
		const user = userEvent.setup();
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		await user.click(
			screen.getByRole("button", {
				name: "Save Aurora Maxi Dress to wishlist",
			}),
		);

		expect(
			screen.getByRole("button", {
				name: "Remove Aurora Maxi Dress from wishlist",
			}),
		).toBeInTheDocument();
	});

	it("increases a quantity and recalculates the subtotal", async () => {
		const user = userEvent.setup();
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		await user.click(
			screen.getByRole("button", {
				name: "Increase quantity of Aurora Maxi Dress",
			}),
		);

		expect(
			screen.getByLabelText("Quantity of Aurora Maxi Dress"),
		).toHaveTextContent("3");
		expect(screen.getAllByText(/25,500/).length).toBeGreaterThan(0);
	});

	it("removes a line and returns to the empty state", async () => {
		const user = userEvent.setup();
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		await user.click(
			screen.getByRole("button", {
				name: "Remove Aurora Maxi Dress from bag",
			}),
		);

		expect(screen.getByText("Your bag is empty")).toBeInTheDocument();
	});
});
