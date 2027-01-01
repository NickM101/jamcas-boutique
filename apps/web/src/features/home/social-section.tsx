import {
	ArrowUpRight,
	Camera,
	MessageCircle,
	Users,
	Video,
} from "lucide-react";

/**
 * Social profiles. Handles are placeholders until the boutique confirms its
 * real accounts; links open the platform rather than a verified profile.
 */
const SOCIALS = [
	{
		icon: Camera,
		name: "Instagram",
		handle: "@jamcasboutique",
		href: "https://instagram.com/jamcasboutique",
		note: "New arrivals and styling reels",
	},
	{
		icon: Video,
		name: "TikTok",
		handle: "@jamcasboutique",
		href: "https://tiktok.com/@jamcasboutique",
		note: "Fitting-room try-ons",
	},
	{
		icon: Users,
		name: "Facebook",
		handle: "Jamcas Boutique",
		href: "https://facebook.com/jamcasboutique",
		note: "Shop updates and events",
	},
	{
		icon: MessageCircle,
		name: "WhatsApp",
		handle: "Chat with us",
		href: "https://wa.me/",
		note: "Ask about a piece or a fitting",
	},
] as const;

export function SocialSection() {
	return (
		<section
			id="social"
			aria-labelledby="social-heading"
			className="mx-auto w-full max-w-[1600px] scroll-mt-28 px-4 py-8 sm:py-10"
		>
			<div className="mb-5 space-y-1.5 sm:mb-6">
				<h2
					id="social-heading"
					className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl"
				>
					Follow the boutique
				</h2>
				<p className="text-muted-foreground max-w-xl text-sm leading-relaxed">
					See what just landed, how we style it, and what’s happening in the
					boutique.
				</p>
			</div>

			<ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{SOCIALS.map(({ icon: Icon, name, handle, href, note }) => (
					<li key={name}>
						<a
							href={href}
							target="_blank"
							rel="noreferrer"
							className="group border-border hover:border-primary/40 hover:bg-secondary/50 flex h-full flex-col justify-between gap-6 rounded-2xl border p-4 transition-colors"
						>
							<div className="flex items-start justify-between gap-2">
								<span className="bg-primary/10 text-primary grid size-10 place-items-center rounded-full">
									<Icon aria-hidden="true" className="size-4.5" />
								</span>
								<ArrowUpRight
									aria-hidden="true"
									className="text-muted-foreground group-hover:text-primary size-4 transition-colors"
								/>
							</div>
							<div className="space-y-0.5">
								<p className="text-sm font-semibold">{name}</p>
								<p className="text-muted-foreground text-xs">{handle}</p>
								<p className="text-muted-foreground pt-1 text-xs leading-relaxed">
									{note}
								</p>
							</div>
						</a>
					</li>
				))}
			</ul>
		</section>
	);
}
