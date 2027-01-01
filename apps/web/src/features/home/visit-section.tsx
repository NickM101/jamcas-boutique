import {
	ArrowRight,
	ArrowUpRight,
	Clock,
	MapPin,
	MessageCircle,
	Navigation,
	Phone,
} from "lucide-react";

import { STORE_INFO } from "@/lib/store-info";

/**
 * Home-page visit card. Replaces the old newsletter block: address, opening
 * hours, phone, WhatsApp and directions, all pointing at the Chuka Town shop.
 */
export function VisitSection() {
	return (
		<section
			id="visit-us"
			aria-labelledby="visit-us-heading"
			className="mx-auto w-full max-w-[1600px] scroll-mt-28 px-4 py-8 sm:py-10"
		>
			<div className="bg-secondary/70 rounded-3xl px-5 py-8 sm:px-8 sm:py-10">
				<div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
					<div className="space-y-4">
						<p className="text-muted-foreground text-xs font-semibold tracking-[0.2em] uppercase">
							Visit us
						</p>
						<h2
							id="visit-us-heading"
							className="font-serif text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
						>
							Come see it in person
						</h2>
						<address className="flex items-start gap-2 text-sm leading-relaxed not-italic">
							<MapPin
								aria-hidden="true"
								className="text-primary mt-0.5 size-4 shrink-0"
							/>
							<span>
								{STORE_INFO.addressLines.map((line) => (
									<span key={line} className="block">
										{line}
									</span>
								))}
							</span>
						</address>
						<a
							href={STORE_INFO.mapsUrl}
							target="_blank"
							rel="noreferrer"
							className="text-primary inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline"
						>
							Open in Google Maps
							<ArrowUpRight aria-hidden="true" className="size-3.5" />
						</a>
					</div>

					<ul className="grid gap-3 sm:grid-cols-2">
						<li className="bg-background/80 space-y-1 rounded-2xl p-4">
							<p className="flex items-center gap-2 text-sm font-semibold">
								<Clock aria-hidden="true" className="text-primary size-4" />
								Hours
							</p>
							<p className="text-muted-foreground text-xs leading-relaxed">
								{STORE_INFO.hours}
							</p>
							<p className="text-muted-foreground text-xs">
								{STORE_INFO.closed}
							</p>
						</li>

						<li className="bg-background/80 space-y-1 rounded-2xl p-4">
							<p className="flex items-center gap-2 text-sm font-semibold">
								<Phone aria-hidden="true" className="text-primary size-4" />
								Telephone
							</p>
							<a
								href={STORE_INFO.phoneHref}
								className="text-muted-foreground hover:text-foreground text-xs transition-colors"
							>
								{STORE_INFO.phone}
							</a>
							<p className="text-muted-foreground text-xs">
								The shop, during opening hours
							</p>
						</li>

						<li className="bg-background/80 space-y-1 rounded-2xl p-4">
							<p className="flex items-center gap-2 text-sm font-semibold">
								<MessageCircle
									aria-hidden="true"
									className="text-primary size-4"
								/>
								WhatsApp
							</p>
							<a
								href={STORE_INFO.whatsappUrl}
								target="_blank"
								rel="noreferrer"
								className="text-muted-foreground hover:text-foreground text-xs transition-colors"
							>
								Message us on WhatsApp
							</a>
							<p className="text-muted-foreground text-xs">
								{STORE_INFO.whatsappNote}
							</p>
						</li>

						<li className="bg-background/80 space-y-1 rounded-2xl p-4">
							<p className="flex items-center gap-2 text-sm font-semibold">
								<Navigation
									aria-hidden="true"
									className="text-primary size-4"
								/>
								Getting here
							</p>
							<p className="text-muted-foreground text-xs leading-relaxed">
								Open the map for directions to our shop in Chuka Town, opposite
								Co-op Bank.
							</p>
							<a
								href={STORE_INFO.directionsUrl}
								target="_blank"
								rel="noreferrer"
								className="text-primary inline-flex items-center gap-1 pt-0.5 text-xs font-semibold underline-offset-4 hover:underline"
							>
								Get directions
								<ArrowRight aria-hidden="true" className="size-3.5" />
							</a>
						</li>
					</ul>
				</div>
			</div>
		</section>
	);
}
