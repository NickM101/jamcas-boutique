import type { AppRouter } from "@jamcas-boutique/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

/**
 * Checkout view types are derived from the API router so the web app never
 * invents prices, stock or sale statuses of its own.
 */
type RouterOutputs = inferRouterOutputs<AppRouter>;

export type SaleDetail = RouterOutputs["sales"]["mine"][number];
export type SaleStatus = SaleDetail["status"];
export type SaleItem = SaleDetail["items"][number];
export type BranchOption = RouterOutputs["catalogue"]["listBranches"][number];
export type AccountOverview = RouterOutputs["account"]["me"];
export type CheckoutResult = RouterOutputs["sales"]["checkout"];
export type ConfirmPaymentOutcome =
	RouterOutputs["sales"]["confirmOnlinePayment"]["outcome"];

/**
 * One bag line. Variant-level so the same product in two sizes or colours is
 * two lines. Prices are integer KES minor units captured when the item was
 * added; the API re-prices the sale at checkout.
 */
export type CartItem = {
	variantId: string;
	quantity: number;
	productName: string;
	sku: string;
	size: string | null;
	colour: string | null;
	unitPriceMinor: number;
	/**
	 * Display fields captured when the piece was added so the bag can show its
	 * photo, link to the product and offer the wishlist heart. Optional because
	 * bags stored before these fields existed only have the core fields; the
	 * bag UI falls back to a placeholder and no link/heart for those lines.
	 */
	slug?: string | null;
	imageUrl?: string | null;
	imageAlt?: string | null;
};

export type AddToCartInput = Omit<CartItem, "quantity"> & { quantity?: number };
