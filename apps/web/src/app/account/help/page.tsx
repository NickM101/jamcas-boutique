import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Bell,
	CalendarClock,
	ChevronRight,
	Clock,
	Coins,
	CreditCard,
	FileText,
	type LucideIcon,
	MapPin,
	MessageCircle,
	Phone,
	RotateCcw,
	Ruler,
	ShieldCheck,
	ShoppingBag,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { EmptyIllustration } from "@/components/store/empty-illustration";
import { STORE_INFO } from "@/lib/store-info";

type HelpLink = {
	href: Route;
	label: string;
	description: string;
	icon: LucideIcon;
};

const ACCOUNT_LINKS: HelpLink[] = [
	{
		href: "/account/orders",
		label: "My purchases",
		description: "Payment status, collection and order details.",
		icon: ShoppingBag,
	},
	{
		href: "/account/reservations",
		label: "My reservations",
		description: "Your fitting appointments and held items.",
		icon: CalendarClock,
	},
	{
		href: "/account/returns",
		label: "My returns",
		description: "Track return and exchange requests.",
		icon: RotateCcw,
	},
	{
		href: "/account/notifications",
		label: "Notifications",
		description: "Updates about bookings, purchases and payments.",
		icon: Bell,
	},
	{
		href: "/account/loyalty",
		label: "Loyalty points",
		description: "Balance, earning rates and points history.",
		icon: Coins,
	},
	{
		href: "/account/measurements",
		label: "My measurements",
		description: "Saved fit snapshots for fittings and orders.",
		icon: Ruler,
	},
];

const POLICY_LINKS: HelpLink[] = [
	{
		href: "/returns",
		label: "Returns and exchanges",
		description: "14 days, unworn with tags. How refunds work.",
		icon: RotateCcw,
	},
	{
		href: "/payments",
		label: "Paying with Paystack",
		description: "How secure online payment works.",
		icon: CreditCard,
	},
	{
		href: "/terms",
		label: "Terms of service",
		description: "Purchases, priority fees and fitting terms.",
		icon: FileText,
	},
	{
		href: "/privacy",
		label: "Privacy policy",
		description: "What personal data we collect and why.",
		icon: ShieldCheck,
	},
];

const FAQS: { question: string; answer: string }[] = [
	{
		question: "How do I collect an online purchase?",
		answer:
			"After payment, bring your order reference to the boutique. You can find it any time under My purchases — open the purchase to see its items and payment status.",
	},
	{
		question: "How do I return or exchange an item?",
		answer:
			"Unworn items with tags can be returned or exchanged within 14 days of a completed purchase. Start the request from My returns, or message us on WhatsApp with your order reference.",
	},
	{
		question: "How does the priority fitting fee work?",
		answer:
			"The KES 200 priority fee guarantees your fitting slot, is credited toward your purchase at the fitting, and is refunded if you cancel at least 24 hours before the appointment.",
	},
	{
		question: "Do I need measurements to book or buy?",
		answer:
			"No — measurements are optional. Saving them under My measurements simply helps us recommend better fits and sizes for your fittings and orders.",
	},
	{
		question: "Where do my loyalty points show?",
		answer:
			"Your balance, current earning and redemption rates, and every points entry live under Loyalty points in your account.",
	},
];

function HelpLinkRow({ link }: { link: HelpLink }) {
	const Icon = link.icon;
	return (
		<li>
			<Link
				href={link.href}
				className="group focus-visible:ring-ring flex min-h-11 items-center gap-3 py-2 focus-visible:ring-2 focus-visible:outline-none"
			>
				<Icon
					aria-hidden="true"
					className="text-muted-foreground group-hover:text-primary size-5 shrink-0 transition-colors"
				/>
				<span className="min-w-0 flex-1">
					<span className="block text-sm font-medium">{link.label}</span>
					<span className="text-muted-foreground block text-xs">
						{link.description}
					</span>
				</span>
				<ChevronRight
					aria-hidden="true"
					className="text-muted-foreground size-4 shrink-0"
				/>
			</Link>
		</li>
	);
}

export default function AccountHelpPage() {
	return (
		<div className="w-full max-w-4xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">Help</h1>
				<p className="text-muted-foreground max-w-2xl text-sm">
					Answers about purchases, fittings, returns and your account — or talk
					to us directly.
				</p>
			</div>

			<section
				aria-labelledby="help-contact-heading"
				className="bg-card grid gap-6 border p-4 sm:p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
			>
				<div className="space-y-4">
					<h2 id="help-contact-heading" className="text-lg font-semibold">
						Talk to the boutique
					</h2>
					<p className="text-muted-foreground text-sm">
						Questions about an order, a fitting or sizing? Message us with your
						reference and we will help.
					</p>
					<div className="flex flex-wrap gap-2">
						<a
							href={STORE_INFO.whatsappUrl}
							target="_blank"
							rel="noreferrer"
							className={buttonVariants({ className: "min-h-11 gap-2" })}
						>
							<MessageCircle aria-hidden="true" className="size-4" />
							WhatsApp us
						</a>
						<a
							href={STORE_INFO.phoneHref}
							className={buttonVariants({
								variant: "outline",
								className: "min-h-11 gap-2",
							})}
						>
							<Phone aria-hidden="true" className="size-4" />
							{STORE_INFO.phone}
						</a>
					</div>
					<ul className="text-muted-foreground space-y-1.5 text-sm">
						<li className="flex items-start gap-2">
							<MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
							<span>
								{STORE_INFO.name}, {STORE_INFO.shortAddress} ·{" "}
								<a
									href={STORE_INFO.directionsUrl}
									target="_blank"
									rel="noreferrer"
									className="underline underline-offset-4"
								>
									Get directions
								</a>
							</span>
						</li>
						<li className="flex items-start gap-2">
							<Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
							<span>
								{STORE_INFO.hours} · {STORE_INFO.closed}
							</span>
						</li>
					</ul>
				</div>
				<EmptyIllustration kind="help" className="mx-auto h-40 md:mx-0" />
			</section>

			<section aria-labelledby="help-account-heading" className="space-y-3">
				<h2 id="help-account-heading" className="text-lg font-semibold">
					Your account
				</h2>
				<ul className="bg-card divide-y border px-4">
					{ACCOUNT_LINKS.map((link) => (
						<HelpLinkRow key={link.href} link={link} />
					))}
				</ul>
			</section>

			<section aria-labelledby="help-policies-heading" className="space-y-3">
				<h2 id="help-policies-heading" className="text-lg font-semibold">
					Policies
				</h2>
				<ul className="bg-card divide-y border px-4">
					{POLICY_LINKS.map((link) => (
						<HelpLinkRow key={link.href} link={link} />
					))}
				</ul>
			</section>

			<section aria-labelledby="help-faq-heading" className="space-y-3">
				<h2 id="help-faq-heading" className="text-lg font-semibold">
					Common questions
				</h2>
				<div className="space-y-2">
					{FAQS.map((faq) => (
						<details key={faq.question} className="bg-card border p-4">
							<summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
								{faq.question}
							</summary>
							<p className="text-muted-foreground pt-2 text-sm">{faq.answer}</p>
						</details>
					))}
				</div>
			</section>
		</div>
	);
}
