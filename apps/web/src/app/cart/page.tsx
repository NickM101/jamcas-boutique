import { CartScreen } from "@/features/checkout/cart-screen";

export default function CartPage() {
	return (
		<main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">Your bag</h1>
				<p className="text-muted-foreground text-sm">
					Review your pieces, then check out or keep browsing.
				</p>
			</div>
			<CartScreen />
		</main>
	);
}
