import type { Metadata } from "next";

import { WishlistView } from "@/features/wishlist/wishlist-view";

export const metadata: Metadata = {
	title: "Wishlist",
	description: "Pieces you have saved for later at Jamcas Boutique.",
};

export default function WishlistPage() {
	return (
		<main className="mx-auto w-full max-w-[1600px] px-4 py-6">
			<header className="mb-6 space-y-2">
				<p className="text-muted-foreground text-xs tracking-widest uppercase">
					Saved for later
				</p>
				<h1 className="text-2xl font-semibold sm:text-3xl">Wishlist</h1>
				<p className="text-muted-foreground max-w-2xl text-sm">
					Keep an eye on the pieces you love. Saved on this device until you
					remove them.
				</p>
			</header>
			<WishlistView />
		</main>
	);
}
