"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";

type Statement = {
	src: string;
	alt: string;
	title: string;
	note: string;
};

const STATEMENTS: Statement[] = [
	{
		src: "/hero/boutique-1.jpg",
		alt: "Two models wearing beaded evening gowns inside the boutique showroom",
		title: "Evening & bridal",
		note: "Beaded gowns for the moments that matter.",
	},
	{
		src: "/hero/boutique-2.jpg",
		alt: "Two models in tailored jackets and floral skirts walking through the boutique",
		title: "Daytime tailoring",
		note: "Polished sets for church, work and everything between.",
	},
	{
		src: "/hero/boutique-3.jpg",
		alt: "Models in a burgundy peplum set and a red lace evening gown",
		title: "Statement colour",
		note: "Bold pieces for celebrations and big entrances.",
	},
	{
		src: "/hero/boutique-4.jpg",
		alt: "Models in a white beaded gown and a navy peplum set beside the boutique windows",
		title: "The fitting-room edit",
		note: "Try it on in Chuka Town before you decide.",
	},
];

const SLIDE_DURATION = 6000;

function usePrefersReducedMotion() {
	const [reduced, setReduced] = useState(false);

	useEffect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => setReduced(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);

	return reduced;
}

/**
 * Two-column hero: the copy column updates with each look while the right
 * column slides through the photos. Images are contained inside a 4:3 frame so
 * the full outfit stays visible in its column.
 */
export function HeroShowcase() {
	const [index, setIndex] = useState(0);
	const [hovered, setHovered] = useState(false);
	const [userPaused, setUserPaused] = useState(false);
	const reducedMotion = usePrefersReducedMotion();
	const count = STATEMENTS.length;
	const active = STATEMENTS[index] ?? STATEMENTS[0];
	const paused = hovered || userPaused || reducedMotion;

	const goTo = (next: number) => setIndex((next + count) % count);

	useEffect(() => {
		if (paused) return;
		const timer = window.setInterval(
			() => setIndex((current) => (current + 1) % STATEMENTS.length),
			SLIDE_DURATION,
		);
		return () => window.clearInterval(timer);
	}, [paused]);

	return (
		<section
			aria-label="Boutique looks"
			aria-roledescription="carousel"
			className="grid min-h-[calc(100svh-10rem)] w-full content-center overflow-hidden lg:h-[max(520px,calc(100svh-10rem))] lg:min-h-0 lg:grid-cols-[0.9fr_1.1fr] lg:content-stretch"
			onMouseEnter={() => setHovered(true)}
			onMouseLeave={() => setHovered(false)}
			onFocusCapture={() => setHovered(true)}
			onBlurCapture={() => setHovered(false)}
		>
			<div className="order-2 flex flex-col justify-center px-5 py-8 sm:px-8 sm:py-10 lg:order-1 lg:px-10 lg:py-14 xl:px-16">
				<p className="text-muted-foreground text-[11px] font-semibold tracking-[0.32em] uppercase">
					<span className="text-primary">
						{String(index + 1).padStart(2, "0")}
					</span>{" "}
					/ {String(count).padStart(2, "0")}
				</p>

				<div
					key={index}
					className="animate-in fade-in slide-in-from-bottom-3 duration-500 motion-reduce:animate-none"
				>
					<h2 className="mt-4 font-serif text-4xl leading-[1.02] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl xl:text-7xl">
						{active.title}
					</h2>
					<p className="text-muted-foreground mt-4 max-w-md text-base leading-relaxed sm:text-lg">
						{active.note}
					</p>
				</div>

				<div className="mt-8 flex items-center gap-2.5">
					<button
						type="button"
						onClick={() => goTo(index - 1)}
						aria-label="Previous look"
						className="border-border bg-background hover:bg-secondary focus-visible:ring-ring inline-flex size-11 items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:outline-none"
					>
						<ChevronLeft aria-hidden="true" className="size-5" />
					</button>
					<button
						type="button"
						onClick={() => setUserPaused((value) => !value)}
						aria-label={userPaused ? "Play slideshow" : "Pause slideshow"}
						aria-pressed={userPaused}
						className="border-border bg-background hover:bg-secondary focus-visible:ring-ring inline-flex size-11 items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:outline-none"
					>
						{userPaused ? (
							<Play aria-hidden="true" className="size-4" />
						) : (
							<Pause aria-hidden="true" className="size-4" />
						)}
					</button>
					<button
						type="button"
						onClick={() => goTo(index + 1)}
						aria-label="Next look"
						className="border-border bg-background hover:bg-secondary focus-visible:ring-ring inline-flex size-11 items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:outline-none"
					>
						<ChevronRight aria-hidden="true" className="size-5" />
					</button>
				</div>

				<div className="mt-5 flex items-center gap-1">
					{STATEMENTS.map((statement, dotIndex) => (
						<button
							key={statement.src}
							type="button"
							onClick={() => goTo(dotIndex)}
							aria-label={`Go to slide ${dotIndex + 1}: ${statement.title}`}
							aria-current={dotIndex === index ? "true" : undefined}
							className="group flex h-9 items-center px-1"
						>
							<span
								className={`h-1 rounded-full transition-all duration-500 ${
									dotIndex === index
										? "bg-primary w-8"
										: "bg-border group-hover:bg-muted-foreground w-4"
								}`}
							/>
						</button>
					))}
				</div>
			</div>

			<div className="order-1 overflow-hidden lg:order-2 lg:self-center">
				<div className="relative aspect-[4/3] w-full">
					<div
						className="flex h-full will-change-transform motion-reduce:transition-none"
						style={{
							transform: `translateX(-${index * 100}%)`,
							transition: "transform 900ms cubic-bezier(0.22, 1, 0.36, 1)",
						}}
					>
						{STATEMENTS.map((statement, slideIndex) => (
							<figure
								key={statement.src}
								aria-hidden={slideIndex !== index}
								aria-roledescription="slide"
								aria-label={`${slideIndex + 1} of ${count}: ${statement.title}`}
								inert={slideIndex !== index}
								className="relative h-full w-full shrink-0"
							>
								<Image
									src={statement.src}
									alt={statement.alt}
									fill
									priority={slideIndex === 0}
									sizes="(min-width: 1024px) 55vw, 100vw"
									className="object-contain"
								/>
							</figure>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}
