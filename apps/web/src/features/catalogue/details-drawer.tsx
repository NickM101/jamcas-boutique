"use client";

import Link from "next/link";
import { useState } from "react";

import { Drawer } from "@/components/store/drawer";

type DetailsTab = "care" | "delivery";

const TABS: { id: DetailsTab; label: string }[] = [
	{ id: "care", label: "Details and care" },
	{ id: "delivery", label: "Delivery and returns" },
];

type DetailsDrawerProps = {
	open: boolean;
	onClose: () => void;
	product: {
		name: string;
		description: string | null;
		styleNumber: string;
		categoryName: string;
	};
};

/** Product details, composition/care guidance and delivery/returns terms. */
export function DetailsDrawer({ open, onClose, product }: DetailsDrawerProps) {
	const [tab, setTab] = useState<DetailsTab>("care");

	return (
		<Drawer open={open} onClose={onClose} title="Details">
			<div className="space-y-5">
				<p className="text-xs tracking-wide uppercase">
					Ref. {product.styleNumber}
				</p>

				<div
					role="tablist"
					aria-label="Product details"
					className="flex gap-4 border-b"
				>
					{TABS.map((entry) => (
						<button
							key={entry.id}
							type="button"
							role="tab"
							id={`details-tab-${entry.id}`}
							aria-selected={tab === entry.id}
							aria-controls={`details-panel-${entry.id}`}
							onClick={() => setTab(entry.id)}
							className="focus-visible:ring-ring aria-selected:border-foreground aria-selected:text-foreground text-muted-foreground -mb-px min-h-11 border-b-2 border-transparent text-xs font-semibold tracking-wide uppercase focus-visible:ring-2 focus-visible:outline-none"
						>
							{entry.label}
						</button>
					))}
				</div>

				<div
					role="tabpanel"
					id="details-panel-care"
					aria-labelledby="details-tab-care"
					hidden={tab !== "care"}
					className="space-y-6 text-sm"
				>
					<section
						aria-labelledby="details-about-heading"
						className="space-y-2"
					>
						<h3
							id="details-about-heading"
							className="text-xs font-semibold uppercase"
						>
							About this piece
						</h3>
						<p className="text-muted-foreground">
							{product.description ??
								`${product.name} from our ${product.categoryName} collection.`}
						</p>
					</section>

					<section aria-labelledby="details-care-heading" className="space-y-2">
						<h3
							id="details-care-heading"
							className="text-xs font-semibold uppercase"
						>
							Care
						</h3>
						<ul className="text-muted-foreground list-disc space-y-1 pl-4">
							<li>Follow the care label sewn inside the garment.</li>
							<li>
								Wash with similar colours and air-dry where the fabric allows.
							</li>
							<li>
								Unsure about a fabric? Ask our team at the counter before
								washing.
							</li>
						</ul>
					</section>
				</div>

				<div
					role="tabpanel"
					id="details-panel-delivery"
					aria-labelledby="details-tab-delivery"
					hidden={tab !== "delivery"}
					className="space-y-6 text-sm"
				>
					<section
						aria-labelledby="details-delivery-heading"
						className="space-y-2"
					>
						<h3
							id="details-delivery-heading"
							className="text-xs font-semibold uppercase"
						>
							Delivery
						</h3>
						<p className="text-muted-foreground">
							Order online and collect at the boutique. Collection is free.
						</p>
					</section>

					<section
						aria-labelledby="details-returns-heading"
						className="space-y-2"
					>
						<h3
							id="details-returns-heading"
							className="text-xs font-semibold uppercase"
						>
							Returns
						</h3>
						<p className="text-muted-foreground">
							Unworn items with their tags can be returned or exchanged within
							14 days of a completed sale. Bring your receipt or order
							reference.{" "}
							<Link
								href="/returns"
								className="text-foreground underline-offset-4 hover:underline"
							>
								Read our returns policy
							</Link>
							.
						</p>
					</section>

					<section aria-labelledby="details-faq-heading" className="space-y-2">
						<h3
							id="details-faq-heading"
							className="text-xs font-semibold uppercase"
						>
							Need help?
						</h3>
						<p className="text-muted-foreground">
							Talk to our team at the boutique or send us a WhatsApp message.
						</p>
					</section>
				</div>
			</div>
		</Drawer>
	);
}
