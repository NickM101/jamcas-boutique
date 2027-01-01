import type { Metadata } from "next";
import Link from "next/link";

import {
	LegalContact,
	LegalPage,
	LegalSection,
} from "@/components/store/legal-page";

export const metadata: Metadata = {
	title: "Paying with Paystack · Jamcas Boutique",
	description:
		"Online orders are paid securely with Paystack — M-Pesa and cards. In the boutique we also accept cash and M-Pesa.",
};

export default function PaymentsPage() {
	return (
		<LegalPage
			eyebrow="Help & policies"
			title="Paying with Paystack"
			description="Online payments at Jamcas Boutique are taken securely by Paystack. This page explains how payment works here, in the boutique, and when something goes wrong."
		>
			<LegalSection title="Paying online">
				<p>
					At checkout you will be redirected to{" "}
					<strong>Paystack&rsquo;s secure checkout</strong> to complete your
					payment. Paystack presents the available options, including{" "}
					<strong>M-Pesa</strong> and <strong>cards</strong>. Your card or
					M-Pesa details are entered on Paystack&rsquo;s pages — they are never
					entered on, or stored by, this website.
				</p>
				<p>
					An online order is confirmed once we receive payment confirmation from
					Paystack for the full total. Keep the payment reference Paystack shows
					you; it is the quickest way for us to trace a payment if anything
					looks wrong.
				</p>
			</LegalSection>

			<LegalSection title="Paying in the boutique">
				<p>
					In our Chuka Town boutique we accept <strong>cash</strong> and{" "}
					<strong>M-Pesa</strong>, recorded by our staff against your sale. A
					sale can be split across cash, M-Pesa and loyalty points. Deposits and
					part-payments are handled in the boutique.
				</p>
			</LegalSection>

			<LegalSection title="Loyalty points as payment">
				<p>
					Points can settle part of a sale at the till or at online checkout, up
					to the limit shown before you pay. The loyalty portion does not earn
					further points. See our account pages for your current balance and the
					exchange rate in force.
				</p>
			</LegalSection>

			<LegalSection title="Refunds">
				<p>
					Refunds are paid back to the original payment method. For returns, see
					our{" "}
					<Link
						href="/returns"
						className="text-foreground underline-offset-4 hover:underline"
					>
						returns policy
					</Link>
					. If a payment was taken but your order was not confirmed, contact us
					with the Paystack reference and we will trace it with Paystack and
					refund or fulfil the order.
				</p>
			</LegalSection>

			<LegalSection title="Staying safe">
				<ul className="list-disc space-y-1.5 pl-5">
					<li>
						Only enter payment details on the Paystack checkout page you are
						sent to from this website.
					</li>
					<li>
						Never share your M-Pesa PIN, card PIN or account password with
						anyone — including anyone claiming to be from Jamcas Boutique.
					</li>
					<li>
						Check the amount and the Jamcas Boutique name on the Paystack page
						before you approve a payment.
					</li>
				</ul>
			</LegalSection>

			<LegalContact />
		</LegalPage>
	);
}
