import type { Metadata } from "next";
import Link from "next/link";

import {
	LegalContact,
	LegalPage,
	LegalSection,
} from "@/components/store/legal-page";

export const metadata: Metadata = {
	title: "Terms of service · Jamcas Boutique",
	description:
		"The terms for shopping, reserving fittings and paying at Jamcas Boutique in Chuka Town, Kenya.",
};

export default function TermsPage() {
	return (
		<LegalPage
			eyebrow="Jamcas Boutique"
			title="Terms of service"
			description="These terms cover shopping on this website, reserving a fitting, and buying in our Chuka Town boutique. By using this site or placing an order, you agree to them."
		>
			<LegalSection title="Orders, prices and availability">
				<p>
					Prices are shown in Kenyan shillings (KES) and include any taxes we
					are required to add. Stock is tracked per piece, so an item shown as
					available can still sell out before your order is paid for. If we
					cannot fulfil an order, we will tell you and refund any payment taken
					for it.
				</p>
				<p>
					The price and items on your order are recorded when your sale is
					completed. Later price changes do not affect completed orders.
				</p>
			</LegalSection>

			<LegalSection title="Collection from the boutique">
				<p>
					We do not offer delivery. Online orders are collected from the
					boutique in Chuka Town — bring your order reference when you come. We
					use your fitting or collection details only to hand your order over
					and to contact you about it.
				</p>
			</LegalSection>

			<LegalSection title="Reservations and fitting fees">
				<p>
					Standard fitting reservations are free. A reservation holds the items
					for your appointment; if your appointment passes without you coming,
					the hold is released.
				</p>
				<p>
					A priority reservation carries a KES 200 fee. The fee is credited
					toward a purchase at your fitting, and is refunded if you cancel at
					least 24 hours before your appointment. If you cancel later or do not
					show up, the fee is not refunded, but it can still be credited toward
					a later purchase — ask us in the boutique.
				</p>
			</LegalSection>

			<LegalSection title="Payments">
				<p>
					Online orders are confirmed only once paid in full. Online payment is
					taken securely by <strong>Paystack</strong>, which presents M-Pesa and
					card options. In the boutique we also accept cash and M-Pesa recorded
					by our staff, and a sale can be split across payment methods. See our{" "}
					<Link
						href="/payments"
						className="text-foreground underline-offset-4 hover:underline"
					>
						payments page
					</Link>{" "}
					for details.
				</p>
			</LegalSection>

			<LegalSection title="Returns and exchanges">
				<p>
					Returns and exchanges are accepted within 14 days of a completed sale
					and refunded to the original payment method. Read our{" "}
					<Link
						href="/returns"
						className="text-foreground underline-offset-4 hover:underline"
					>
						returns policy
					</Link>{" "}
					for how to start a return and what to bring.
				</p>
			</LegalSection>

			<LegalSection title="Loyalty points">
				<p>
					Points are earned only on sales that are fully settled, and can be
					redeemed on later purchases within the limits shown at checkout.
					Loyalty rates may change over time; the rates in force at the time of
					a sale apply to that sale. Points earned on a returned amount are
					reversed when the return is refunded.
				</p>
			</LegalSection>

			<LegalSection title="Your account and measurements">
				<p>
					Keep your account details accurate and your password private. You are
					responsible for activity under your account. Measurements are
					optional, are only visible to you and to senior staff helping you, and
					can be deleted from your account at any time. See our{" "}
					<Link
						href="/privacy"
						className="text-foreground underline-offset-4 hover:underline"
					>
						privacy policy
					</Link>{" "}
					for how we handle your information.
				</p>
			</LegalSection>

			<LegalSection title="Using this website">
				<p>
					Please do not misuse this site — for example by trying to access other
					customers&rsquo; accounts, disrupting the service, or placing orders
					with incorrect payment details. We may cancel orders or reservations
					that appear to misuse stock holds or payment systems.
				</p>
			</LegalSection>

			<LegalSection title="Changes and governing law">
				<p>
					We may update these terms from time to time. The version on this page
					when you place an order applies to that order. These terms are
					governed by the laws of Kenya.
				</p>
			</LegalSection>

			<LegalContact />
		</LegalPage>
	);
}
