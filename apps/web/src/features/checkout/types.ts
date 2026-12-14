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
	/** Branch the customer was browsing, used only as a checkout hint. */
	branchHint?: string;
};

export type AddToCartInput = Omit<CartItem, "quantity"> & { quantity?: number };
