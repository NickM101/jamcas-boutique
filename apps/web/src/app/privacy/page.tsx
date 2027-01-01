import type { Metadata } from "next";

import {
	LegalContact,
	LegalPage,
	LegalSection,
} from "@/components/store/legal-page";

export const metadata: Metadata = {
	title: "Privacy policy · Jamcas Boutique",
	description:
		"How Jamcas Boutique collects, uses and protects your personal information, including measurements and engagement tracking.",
};

export default function PrivacyPage() {
	return (
		<LegalPage
			eyebrow="Jamcas Boutique"
			title="Privacy policy"
			description="This policy explains what personal information we collect when you shop or reserve with us, why we collect it, and the choices you have. We collect only what we need to run the boutique."
		>
			<LegalSection title="What we collect">
				<p>
					<strong>Account details.</strong> When you create an account, your
					name, email address and phone number, so we can identify your orders,
					reservations and loyalty points.
				</p>
				<p>
					<strong>Orders and reservations.</strong> The items you buy or
					reserve, fitting appointments, collection and return history — so we
					can fulfil your order and help you in the boutique.
				</p>
				<p>
					<strong>Measurements (optional).</strong> If you add them, your body
					measurements and notes, to help recommend sizes. You can skip this
					entirely, update it, or delete your history at any time.
				</p>
				<p>
					<strong>Activity (signed-in customers only).</strong> For signed-in
					customers we record events such as product views, searches, occasion
					views, reservations and purchases, and use them to show explainable
					recommendations like &ldquo;recently viewed&rdquo;. We record no
					anonymous tracking and use no third-party analytics. You can opt out
					from your account page; opting out stops new events and deletes your
					existing ones.
				</p>
				<p>
					<strong>Payments.</strong> Card and M-Pesa details are entered on
					Paystack&rsquo;s secure checkout. We receive the payment confirmation
					and reference, not your full card number. In the boutique, staff
					record cash or M-Pesa payments against your sale.
				</p>
				<p>
					<strong>Messages and newsletter.</strong> If you subscribe to our
					newsletter, your email address. If you message us on WhatsApp, the
					phone number you message from.
				</p>
			</LegalSection>

			<LegalSection title="Who can see your measurements">
				<p>
					Your measurements are restricted personal data. Only you and senior
					staff (owner or manager) helping with your fitting or order can view
					them. Sales and inventory staff do not have access, and staff cannot
					add or edit your measurements for you.
				</p>
			</LegalSection>

			<LegalSection title="How we use your information">
				<p>
					To process orders and payments, hold reservations, run loyalty points,
					send order and fitting notices, and — for signed-in customers who have
					not opted out — to personalise recommendations. We do not sell your
					personal data.
				</p>
			</LegalSection>

			<LegalSection title="Who we share it with">
				<p>
					Only the service providers needed to run the boutique:{" "}
					<strong>Paystack</strong> to take online payments, and our email
					provider to send order and appointment notices. We do not share your
					information for anyone else&rsquo;s marketing.
				</p>
			</LegalSection>

			<LegalSection title="How long we keep it">
				<ul className="list-disc space-y-1.5 pl-5">
					<li>
						Activity events are deleted after <strong>90 days</strong>.
					</li>
					<li>
						In-app notifications are kept for <strong>180 days</strong>, then
						deleted.
					</li>
					<li>
						Measurements stay until you delete them or we delete your account.
					</li>
					<li>
						Order, payment and return records are kept as our business and tax
						records require.
					</li>
				</ul>
			</LegalSection>

			<LegalSection title="Your choices">
				<p>
					You can opt out of activity tracking, delete your measurement history,
					and unsubscribe from the newsletter at any time from your account.
					Contact us to see, correct or delete your personal information — we
					will help within a reasonable time, keeping only what the law requires
					us to retain.
				</p>
			</LegalSection>

			<LegalSection title="Security">
				<p>
					Accounts are protected by sign-in on encrypted connections, staff
					access is limited by role, and only senior staff can view
					measurements. Please keep your password private and tell us at once if
					you think someone else has used your account.
				</p>
			</LegalSection>

			<LegalContact />
		</LegalPage>
	);
}
