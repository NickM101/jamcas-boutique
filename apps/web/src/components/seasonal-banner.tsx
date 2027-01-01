import type { SVGProps } from "react";

type DecorProps = SVGProps<SVGSVGElement>;

function Sparkle({ className, ...props }: DecorProps) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="currentColor"
			aria-hidden="true"
			focusable="false"
			className={className}
			{...props}
		>
			<path d="M12 1c.9 6 4.1 9.2 10.1 10.1C16.1 12 12.9 15.2 12 21.2 11.1 15.2 7.9 12 1.9 11.1 7.9 10.2 11.1 7 12 1Z" />
		</svg>
	);
}

function Snowflake({ className, ...props }: DecorProps) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.1"
			strokeLinecap="round"
			aria-hidden="true"
			focusable="false"
			className={className}
			{...props}
		>
			{[0, 60, 120].map((angle) => (
				<path
					key={angle}
					d="M12 2v20M9.4 4.4 12 7l2.6-2.6M9.4 19.6 12 17l2.6 2.6"
					transform={`rotate(${angle} 12 12)`}
				/>
			))}
		</svg>
	);
}

function PineSprig({ className, ...props }: DecorProps) {
	return (
		<svg
			viewBox="0 0 88 48"
			fill="none"
			aria-hidden="true"
			focusable="false"
			className={className}
			{...props}
		>
			<g stroke="currentColor" strokeLinecap="round">
				<path d="M5 41C24 38 43 29 64 10" strokeWidth="1.5" />
				<path d="M10 42C20 41 30 35 38 26" strokeWidth="1.2" opacity=".85" />
				<g strokeWidth="1.1">
					<path d="M12 40Q9 36 7 33" />
					<path d="M12 40Q16 44 18 46" />
					<path d="M18 38.5Q15 34 13 30" />
					<path d="M18 38.5Q22 42 24 44" />
					<path d="M24 36.8Q21 32 19 28" />
					<path d="M24 36.8Q28 40 30 42" />
					<path d="M30 34.6Q27 30 25 25.5" />
					<path d="M30 34.6Q34 37.5 36 39.5" />
					<path d="M36 31.8Q33 27 31 22.5" />
					<path d="M36 31.8Q40 34.5 42 36.5" />
					<path d="M42 28.5Q39 23.5 37.5 19" />
					<path d="M42 28.5Q46 31 48 32.5" />
					<path d="M48 24.5Q46 19.5 44.5 15" />
					<path d="M48 24.5Q52 27 54 28" />
					<path d="M54 20Q52.5 15 51.5 10.5" />
					<path d="M54 20Q58 22 60 23" />
					<path d="M60 14.8Q59 10 58.5 5.5" />
					<path d="M60 14.8Q63.5 16.5 66 17.5" />
					<path d="M65 9.8Q65 5 65.5 1.5" />
					<path d="M65 9.8Q68 11 70 12" />
					<path d="M16 40.5Q12 38 9 36" />
					<path d="M16 40.5Q19 43 21 44" />
					<path d="M23 38Q19 35 16 33" />
					<path d="M23 38Q26 40 28 41.5" />
					<path d="M30 34Q26 31 24 28.5" />
					<path d="M30 34Q33 35.5 35 36.5" />
					<path d="M36 28.5Q32 26 30 23.5" />
					<path d="M36 28.5Q39 30 41 30.5" />
				</g>
			</g>
			<path d="M8 41C2 37 1 29 5 24c6 4 9 11 3 17Z" fill="#4e7a58" />
			<path
				d="M8 40C7 34 6 30 5.5 26"
				stroke="#9fc0a6"
				strokeLinecap="round"
				opacity=".7"
			/>
			<circle cx="10" cy="36" r="2.2" fill="#c0454b" />
			<circle cx="14" cy="33" r="2.6" fill="#d4555a" />
			<circle cx="7" cy="40" r="1.7" fill="#b83c43" />
			<path
				d="M73 4c.4 2.8 1.9 4.3 4.7 4.7-2.8.4-4.3 1.9-4.7 4.7-.4-2.8-1.9-4.3-4.7-4.7 2.8-.4 4.3-1.9 4.7-4.7Z"
				fill="#e8c67a"
			/>
		</svg>
	);
}

function Ornament({
	color,
	className,
	...props
}: DecorProps & { color: string }) {
	return (
		<svg
			viewBox="0 0 16 30"
			fill="none"
			aria-hidden="true"
			focusable="false"
			className={className}
			{...props}
		>
			<path d="M8 0v5" stroke="#e8c67a" strokeWidth="1" />
			<rect x="6" y="5" width="4" height="2.6" rx=".8" fill="#e8c67a" />
			<circle cx="8" cy="16" r="6.8" fill={color} />
			<path
				d="M4.6 13.2c1-1.7 2.8-2.7 4.8-2.6"
				stroke="rgba(255,255,255,.4)"
				strokeWidth="1.1"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export function SeasonalBanner() {
	return (
		<div className="seasonal-banner relative overflow-hidden text-center">
			<div aria-hidden="true" className="pointer-events-none absolute inset-0">
				<Ornament
					color="#b3383f"
					className="banner-sway absolute top-0 left-[9%] hidden h-8 w-auto [animation-delay:0.6s] sm:block"
				/>
				<Ornament
					color="#d4a53f"
					className="banner-sway absolute top-0 right-[10%] hidden h-7 w-auto [animation-delay:1.6s] sm:block"
				/>
				<Snowflake className="banner-twinkle absolute top-2 left-[3%] size-3 text-white/60 [animation-delay:0.2s] sm:size-3.5" />
				<Snowflake className="banner-twinkle absolute top-1/2 left-[17%] hidden size-2.5 text-white/45 [animation-delay:1.4s] sm:block" />
				<Snowflake className="banner-twinkle absolute top-3 right-[4%] size-2.5 text-white/55 [animation-delay:0.8s] sm:size-3" />
				<Snowflake className="banner-twinkle absolute top-1/2 right-[18%] hidden size-2 text-white/40 [animation-delay:2s] sm:block" />
				<Snowflake className="banner-twinkle absolute bottom-1 left-[5%] hidden size-2 text-white/35 [animation-delay:2.6s] md:block" />
				<Snowflake className="banner-twinkle absolute top-1 right-[7%] hidden size-2 text-white/35 [animation-delay:3.1s] md:block" />
				<Sparkle className="banner-twinkle absolute top-2 left-[28%] hidden size-2 text-[#e8c67a]/70 [animation-delay:1.1s] md:block" />
				<Sparkle className="banner-twinkle absolute right-[29%] bottom-2 hidden size-1.5 text-[#e8c67a]/60 [animation-delay:2.4s] md:block" />
				<Sparkle className="banner-twinkle absolute bottom-1 left-[38%] hidden size-1.5 text-[#e8c67a]/50 [animation-delay:3.6s] lg:block" />
				<Sparkle className="banner-twinkle absolute top-1 right-[38%] hidden size-2 text-[#e8c67a]/50 [animation-delay:1.8s] lg:block" />
			</div>
			<div className="relative mx-auto flex max-w-[1600px] items-center justify-center gap-2 px-3 sm:gap-6">
				<PineSprig className="hidden h-10 w-auto shrink-0 text-[#b7cdb9]/90 sm:block" />
				<div className="min-w-0">
					<p className="font-serif text-[15px] font-semibold tracking-wide text-balance text-[#f7e2b3] sm:text-lg">
						Merry Christmas <span className="text-[#d8b06a]">&amp;</span> Happy
						New Year
					</p>
					<p className="mt-0.5 text-[11px] tracking-wide text-balance text-[#e6ecdf]/85 sm:text-xs">
						Wishing you joy, confidence, and beautiful moments in every outfit.
					</p>
				</div>
				<PineSprig className="hidden h-10 w-auto shrink-0 -scale-x-100 text-[#b7cdb9]/90 sm:block" />
			</div>
		</div>
	);
}
