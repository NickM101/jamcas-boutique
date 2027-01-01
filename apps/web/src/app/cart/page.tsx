import { BagRecommendations } from "@/features/checkout/bag-recommendations";
import { CartScreen } from "@/features/checkout/cart-screen";

export default function CartPage() {
	return (
		<main className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
			<CartScreen />
			<BagRecommendations />
		</main>
	);
}
