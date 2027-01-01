"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Check } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { useCart } from "./cart-context";
import type { CartItem } from "./types";

type AddToBagProps = {
	variant: Omit<CartItem, "quantity">;
	/** Product photo used for the fly-to-bag animation. */
	imageUrl?: string | null;
	/** True when the selected variant has no stock anywhere. */
	disabled?: boolean;
	/** Extra control rendered beside the add button (e.g. wishlist). */
	actions?: ReactNode;
};

function prefersReducedMotion() {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * Animate a thumbnail from the add button into the header bag.
 *
 * Uses the Web Animations API so no extra state or portal is needed; the
 * element removes itself when the animation finishes. Reduced motion and
 * environments without `Element.animate` (jsdom) skip it entirely.
 */
export function flyToBag(origin: HTMLElement, imageUrl?: string | null) {
	if (prefersReducedMotion()) {
		return;
	}
	const target = document.querySelector<HTMLElement>("[data-cart-target]");
	if (!target) {
		return;
	}

	const from = origin.getBoundingClientRect();
	const to = target.getBoundingClientRect();
	if (from.width === 0 && from.height === 0) {
		return;
	}

	const floater = document.createElement("div");
	floater.setAttribute("aria-hidden", "true");
	floater.style.cssText = [
		"position:fixed",
		`left:${from.left + from.width / 2 - 20}px`,
		`top:${from.top + from.height / 2 - 20}px`,
		"width:40px",
		"height:40px",
		"z-index:60",
		"pointer-events:none",
		"border-radius:9999px",
		"overflow:hidden",
		"box-shadow:0 6px 18px rgb(0 0 0 / 0.25)",
	].join(";");

	if (imageUrl) {
		const image = document.createElement("img");
		image.src = imageUrl;
		image.alt = "";
		image.style.cssText = "width:100%;height:100%;object-fit:cover";
		floater.appendChild(image);
	} else {
		floater.style.background = "var(--primary)";
	}

	document.body.appendChild(floater);

	if (typeof floater.animate !== "function") {
		floater.remove();
		return;
	}

	const dx = to.left + to.width / 2 - (from.left + from.width / 2);
	const dy = to.top + to.height / 2 - (from.top + from.height / 2);

	const animation = floater.animate(
		[
			{ transform: "translate(0, 0) scale(1)", opacity: 1 },
			{
				transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 70}px) scale(0.7)`,
				opacity: 1,
				offset: 0.55,
			},
			{
				transform: `translate(${dx}px, ${dy}px) scale(0.15)`,
				opacity: 0.3,
			},
		],
		{ duration: 650, easing: "cubic-bezier(0.55, 0, 0.85, 0.36)" },
	);
	animation.onfinish = () => floater.remove();
	animation.oncancel = () => floater.remove();
}

/**
 * Add action on the product detail page.
 *
 * One click adds one unit; the quantity is edited in the bag or at checkout.
 * Stock is checked at checkout inside the API transaction.
 *
 * Clicking swaps the button to "Added" and reveals the confirmation row
 * ("Added … to your bag." + View bag). That state remains for as long as this
 * variant is selected — the parent keys this component by variant, so picking
 * another size or colour resets it. Clicking "Added" again adds another unit.
 */
export function AddToBag({
	variant,
	imageUrl,
	disabled = false,
	actions,
}: AddToBagProps) {
	const cart = useCart();
	const [added, setAdded] = useState(false);

	function add(event: React.MouseEvent<HTMLButtonElement>) {
		if (disabled) {
			return;
		}
		cart.addItem({ ...variant, quantity: 1 });
		setAdded(true);
		flyToBag(event.currentTarget, imageUrl);
	}

	return (
		<div className="space-y-3">
			<div className="flex items-stretch gap-2">
				<Button
					type="button"
					size="lg"
					className="min-h-11 flex-1"
					disabled={disabled}
					data-testid="add-to-bag-button"
					onClick={add}
				>
					{added ? (
						<>
							<Check aria-hidden="true" className="animate-check-pop" />
							Added
						</>
					) : (
						"Add to bag"
					)}
				</Button>
				{actions}
			</div>

			{added ? (
				<div
					role="status"
					className="animate-in fade-in slide-in-from-top-1 flex flex-wrap items-center justify-between gap-2 text-sm"
				>
					<span>Added {variant.productName} to your bag.</span>
					<Link
						href="/cart"
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						View bag
					</Link>
				</div>
			) : null}
		</div>
	);
}
