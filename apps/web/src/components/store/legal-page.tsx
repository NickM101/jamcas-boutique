import { ArrowUpRight, MapPin, MessageCircle, Phone } from "lucide-react";
import type { ReactNode } from "react";

import { STORE_INFO } from "@/lib/store-info";

/** Shared shell for the public policy pages linked from the footer. */
export function LegalPage({
	eyebrow,
	title,
	description,
	children,
}: {
	eyebrow: string;
	title: string;
	description: string;
	children: ReactNode;
}) {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-12">
			<header className="space-y-3">
				<p className="text-muted-foreground text-xs font-semibold tracking-[0.2em] uppercase">
					{eyebrow}
				</p>
				<h1 className="font-serif text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
					{title}
				</h1>
				<p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
					{description}
				</p>
				<p className="text-muted-foreground text-xs">
					Last updated · 15 December 2026
				</p>
			</header>
			<div className="mt-8 space-y-8">{children}</div>
		</main>
	);
}

export function LegalSection({
	title,
	id,
	children,
}: {
	title: string;
	id?: string;
	children: ReactNode;
}) {
	return (
		<section aria-labelledby={id ?? undefined} className="space-y-2.5">
			<h2 id={id} className="font-serif text-xl font-semibold tracking-tight">
				{title}
			</h2>
			<div className="text-muted-foreground [&_strong]:text-foreground space-y-2.5 text-sm leading-relaxed [&_strong]:font-semibold">
				{children}
			</div>
		</section>
	);
}

/** Contact block shared by the policy pages, sourced from STORE_INFO. */
export function LegalContact() {
	return (
		<LegalSection title="Contact us">
			<ul className="space-y-2">
				<li className="flex items-start gap-1.5">
					<MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
					<span>
						{STORE_INFO.addressLines.map((line) => (
							<span key={line} className="block">
								{line}
							</span>
						))}{" "}
						<a
							href={STORE_INFO.mapsUrl}
							target="_blank"
							rel="noreferrer"
							className="text-foreground inline-flex items-center gap-0.5 font-medium underline-offset-4 hover:underline"
						>
							Open in Google Maps
							<ArrowUpRight aria-hidden="true" className="size-3.5" />
						</a>
					</span>
				</li>
				<li>
					<a
						href={STORE_INFO.phoneHref}
						className="text-foreground inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
					>
						<Phone aria-hidden="true" className="size-4" />
						{STORE_INFO.phone}
					</a>{" "}
					· {STORE_INFO.hours}
				</li>
				<li>
					<a
						href={STORE_INFO.whatsappUrl}
						target="_blank"
						rel="noreferrer"
						className="text-foreground inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
					>
						<MessageCircle aria-hidden="true" className="size-4" />
						Message us on WhatsApp
					</a>
				</li>
			</ul>
		</LegalSection>
	);
}
