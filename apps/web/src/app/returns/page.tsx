import type { Metadata } from "next";
import Link from "next/link";

import {
	LegalContact,
	LegalPage,
	LegalSection,
} from "@/components/store/legal-page";

export const metadata: Metadata = {
	title: "Returns and exchanges · Jamcas Boutique",
	description:
		"Return or exchange unworn items within 14 days of a completed sale for a refund to the original payment method.",
};

export default function ReturnsPage() {
	return (
		<LegalPage
			eyebrow="Help & policies"
			title="Returns and exchanges"
			description="Changed your mind or picked the wrong size? Unworn items with their tags can be returned or exchanged within 14 days of a completed sale."
		>
			<LegalSection title="Start a return">
				<p>
					If you have an account, start from{" "}
					<Link
						href="/account/returns"
						className="text-foreground underline-offset-4 hover:underline"
					>
						Your account → My returns
					</Link>{" "}
					and pick the completed order. You can also visit the boutique in Chuka
					Town, call, or message us on WhatsApp with your order reference — we
					will raise the request for you.
				</p>
			</LegalSection>

			<LegalSection title="What to bring">
				<ul className="list-disc space-y-1.5 pl-5">
					<li>The item, unworn, with its tags still attached.</li>
					<li>Your receipt or order reference.</li>
					<li>
						If you paid with loyalty points, your refund is split back across
						the original tenders.
					</li>
				</ul>
			</LegalSection>

			<LegalSection title="How refunds work">
				<p>
					Once our team has checked the item, sellable items go back into stock;
					damaged items are not resold. Refunds go back to the{" "}
					<strong>original payment method</strong> — cash, M-Pesa or card as you
					originally paid — and any loyalty points earned on the returned amount
					are reversed. We record the refund against your return so you can
					track its status in your account.
				</p>
			</LegalSection>

			<LegalSection title="Exchanges">
				<p>
					If you would rather exchange for a different size or piece, tell us
					when you start the return. Exchanges depend on stock at the boutique
					at the time; if the new item costs more or less, we settle the
					difference in the boutique.
				</p>
			</LegalSection>

			<LegalSection title="Priority reservation fees">
				<p>
					The KES 200 priority reservation fee is separate from returns. It is
					credited toward a purchase at your fitting, and refunded if you cancel
					at least 24 hours before your appointment. See our{" "}
					<Link
						href="/terms"
						className="text-foreground underline-offset-4 hover:underline"
					>
						terms of service
					</Link>
					.
				</p>
			</LegalSection>

			<LegalSection title="Faulty items">
				<p>
					If an item arrives faulty or is not what you ordered, contact us with
					your order reference as soon as you notice and we will put it right.
				</p>
			</LegalSection>

			<LegalContact />
		</LegalPage>
	);
}
