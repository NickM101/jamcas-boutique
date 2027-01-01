import { cn } from "@jamcas-boutique/ui/lib/utils";

export type EmptyIllustrationKind =
	| "reservations"
	| "measurements"
	| "loyalty"
	| "notifications"
	| "wishlist"
	| "help"
	| "purchases"
	| "returns";

/**
 * Small decorative SVG scenes for empty states, one motif per account
 * section on a shared boutique-arch backdrop. Purely visual (aria-hidden);
 * the adjacent heading carries the meaning.
 */
export function EmptyIllustration({
	kind,
	className,
}: {
	kind: EmptyIllustrationKind;
	className?: string;
}) {
	return (
		<svg
			data-testid={`empty-illustration-${kind}`}
			viewBox="0 0 220 150"
			aria-hidden="true"
			focusable="false"
			className={cn("h-36 w-auto max-w-full", className)}
		>
			{/* Boutique arch backdrop and floor */}
			<path d="M42 138V72a68 68 0 0 1 136 0v66z" className="fill-primary/10" />
			<path
				d="M58 138V76a52 52 0 0 1 104 0v62"
				fill="none"
				className="stroke-primary/25"
				strokeWidth="2"
			/>
			<rect
				x="24"
				y="137"
				width="172"
				height="3"
				className="fill-foreground/15"
			/>

			{kind === "reservations" ? (
				<>
					<rect
						x="82"
						y="58"
						width="56"
						height="46"
						className="fill-background stroke-foreground/30"
						strokeWidth="2"
					/>
					<rect
						x="82"
						y="58"
						width="56"
						height="12"
						className="fill-primary/60"
					/>
					<line
						x1="94"
						y1="52"
						x2="94"
						y2="62"
						className="stroke-foreground/40"
						strokeWidth="3"
					/>
					<line
						x1="126"
						y1="52"
						x2="126"
						y2="62"
						className="stroke-foreground/40"
						strokeWidth="3"
					/>
					<circle cx="95" cy="82" r="3" className="fill-foreground/35" />
					<circle cx="110" cy="82" r="3" className="fill-foreground/35" />
					<circle cx="125" cy="82" r="3" className="fill-foreground/35" />
					<circle cx="95" cy="94" r="3" className="fill-amber-500/80" />
					<circle cx="110" cy="94" r="3" className="fill-foreground/35" />
					<circle
						cx="142"
						cy="108"
						r="13"
						className="stroke-foreground/25 fill-amber-400/80"
						strokeWidth="2"
					/>
					<path
						d="M142 100v8l5 3"
						fill="none"
						className="stroke-foreground/60"
						strokeWidth="2"
					/>
				</>
			) : null}

			{kind === "measurements" ? (
				<>
					<rect
						x="100"
						y="34"
						width="20"
						height="100"
						rx="3"
						className="stroke-foreground/25 fill-amber-400/70"
						strokeWidth="2"
					/>
					<line
						x1="100"
						y1="54"
						x2="109"
						y2="54"
						className="stroke-foreground/50"
						strokeWidth="2"
					/>
					<line
						x1="100"
						y1="70"
						x2="109"
						y2="70"
						className="stroke-foreground/50"
						strokeWidth="2"
					/>
					<line
						x1="100"
						y1="86"
						x2="109"
						y2="86"
						className="stroke-foreground/50"
						strokeWidth="2"
					/>
					<line
						x1="100"
						y1="102"
						x2="109"
						y2="102"
						className="stroke-foreground/50"
						strokeWidth="2"
					/>
					<line
						x1="100"
						y1="118"
						x2="109"
						y2="118"
						className="stroke-foreground/50"
						strokeWidth="2"
					/>
					<circle
						cx="110"
						cy="34"
						r="7"
						className="fill-background stroke-foreground/30"
						strokeWidth="2"
					/>
					<path
						d="M134 62c10 6 12 18 4 26"
						fill="none"
						className="stroke-amber-600/60"
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<circle cx="142" cy="92" r="4" className="fill-primary/50" />
					<circle cx="76" cy="80" r="4" className="fill-primary/40" />
				</>
			) : null}

			{kind === "loyalty" ? (
				<>
					<ellipse
						cx="97"
						cy="62"
						rx="13"
						ry="7"
						className="fill-amber-500/60"
						transform="rotate(-24 97 62)"
					/>
					<ellipse
						cx="123"
						cy="62"
						rx="13"
						ry="7"
						className="fill-amber-500/60"
						transform="rotate(24 123 62)"
					/>
					<rect
						x="78"
						y="70"
						width="64"
						height="14"
						className="fill-primary/70"
					/>
					<rect
						x="84"
						y="84"
						width="52"
						height="40"
						className="fill-primary/25 stroke-foreground/25"
						strokeWidth="2"
					/>
					<rect
						x="105"
						y="70"
						width="10"
						height="54"
						className="fill-amber-500/80"
					/>
					<circle
						cx="64"
						cy="74"
						r="9"
						className="stroke-foreground/20 fill-amber-400/70"
						strokeWidth="2"
					/>
					<circle
						cx="156"
						cy="82"
						r="9"
						className="stroke-foreground/20 fill-amber-400/70"
						strokeWidth="2"
					/>
					<path
						d="M68 44v10M63 49h10"
						className="stroke-amber-600/70"
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<path
						d="M152 40v10M147 45h10"
						className="stroke-amber-600/70"
						strokeWidth="3"
						strokeLinecap="round"
					/>
				</>
			) : null}

			{kind === "notifications" ? (
				<>
					<circle cx="110" cy="52" r="4" className="fill-primary/70" />
					<path
						d="M110 56a19 19 0 0 1 19 19v21l6 11H85l6-11V75a19 19 0 0 1 19-19z"
						className="fill-primary/25 stroke-foreground/30"
						strokeWidth="2"
					/>
					<circle cx="110" cy="120" r="5" className="fill-amber-500/80" />
					<circle cx="74" cy="66" r="4" className="fill-amber-500/70" />
					<circle cx="148" cy="60" r="4" className="fill-primary/50" />
					<path
						d="M150 84v12M144 90h12"
						className="stroke-amber-600/70"
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<path
						d="M66 92v10M61 97h10"
						className="stroke-primary/50"
						strokeWidth="3"
						strokeLinecap="round"
					/>
				</>
			) : null}

			{kind === "wishlist" ? (
				<>
					<path
						d="M110 52v-6a8 8 0 1 1 8 8"
						fill="none"
						className="stroke-foreground/40"
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<path
						d="M110 118C70 92 64 68 82 55c10-7 23-2 28 9 5-11 18-16 28-9 18 13 12 37-28 63z"
						className="fill-rose-500/25 stroke-rose-500/60"
						strokeWidth="2"
					/>
					<circle cx="70" cy="52" r="4" className="fill-amber-500/70" />
					<circle cx="152" cy="64" r="4" className="fill-primary/40" />
					<path
						d="M150 96v10M145 101h10"
						className="stroke-rose-500/60"
						strokeWidth="3"
						strokeLinecap="round"
					/>
				</>
			) : null}

			{kind === "help" ? (
				<>
					<path
						d="M72 56h76a6 6 0 0 1 6 6v34a6 6 0 0 1-6 6h-42l-18 16v-16H72a6 6 0 0 1-6-6V62a6 6 0 0 1 6-6z"
						className="fill-primary/20 stroke-foreground/30"
						strokeWidth="2"
					/>
					<circle cx="92" cy="79" r="4" className="fill-foreground/40" />
					<circle cx="110" cy="79" r="4" className="fill-foreground/40" />
					<circle cx="128" cy="79" r="4" className="fill-foreground/40" />
					<circle cx="158" cy="52" r="5" className="fill-amber-500/80" />
					<path
						d="M62 44v10M57 49h10"
						className="stroke-amber-600/70"
						strokeWidth="3"
						strokeLinecap="round"
					/>
				</>
			) : null}

			{kind === "purchases" ? (
				<>
					<path
						d="M96 66a14 13 0 0 1 28 0"
						fill="none"
						className="stroke-foreground/40"
						strokeWidth="3"
					/>
					<path
						d="M82 66h56l6 60H76z"
						className="fill-primary/25 stroke-foreground/30"
						strokeWidth="2"
					/>
					<path
						d="M102 98h16M110 90v16"
						className="stroke-amber-600/80"
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<circle cx="68" cy="72" r="4" className="fill-amber-500/70" />
					<circle cx="154" cy="84" r="4" className="fill-primary/40" />
				</>
			) : null}

			{kind === "returns" ? (
				<>
					<path
						d="M86 54a28 28 0 1 1-8 20"
						fill="none"
						className="stroke-amber-600/80"
						strokeWidth="3"
						strokeLinecap="round"
					/>
					<path d="M72 66l14 2-4 12z" className="fill-amber-500/80" />
					<rect
						x="76"
						y="82"
						width="68"
						height="13"
						className="fill-primary/60"
					/>
					<rect
						x="82"
						y="95"
						width="56"
						height="32"
						className="fill-primary/25 stroke-foreground/25"
						strokeWidth="2"
					/>
					<line
						x1="110"
						y1="82"
						x2="110"
						y2="127"
						className="stroke-amber-600/60"
						strokeWidth="3"
					/>
				</>
			) : null}
		</svg>
	);
}
