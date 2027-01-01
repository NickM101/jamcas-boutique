"use client";

import { Check, LayoutTemplate, X } from "lucide-react";
import { useState } from "react";

const variants = [
	{ id: "classic", label: "Classic", detail: "Brand + categories + search" },
	{
		id: "search",
		label: "Search first",
		detail: "Search leads, categories below",
	},
	{
		id: "editorial",
		label: "Editorial",
		detail: "Quiet brand, spacious links",
	},
] as const;

export function NavbarPlayground() {
	const [open, setOpen] = useState(false);
	const [selected, setSelected] =
		useState<(typeof variants)[number]["id"]>("classic");
	const applyVariant = (id: (typeof variants)[number]["id"]) => {
		setSelected(id);
		window.dispatchEvent(new CustomEvent("navbar-variant", { detail: id }));
	};

	return (
		<>
			<button
				type="button"
				onClick={() => setOpen((value) => !value)}
				aria-label="Choose navbar design"
				aria-expanded={open}
				className="bg-primary text-primary-foreground fixed right-5 bottom-5 z-[70] inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold shadow-xl transition-transform hover:-translate-y-0.5"
			>
				{open ? (
					<X className="size-4" />
				) : (
					<LayoutTemplate className="size-4" />
				)}{" "}
				Navbar styles
			</button>
			{open && (
				<aside
					aria-label="Navbar design playground"
					className="bg-card text-card-foreground fixed right-5 bottom-20 z-[70] w-[min(20rem,calc(100vw-2.5rem))] rounded-2xl border p-4 shadow-2xl"
				>
					<p className="font-serif text-lg font-semibold">Try a direction</p>
					<p className="text-muted-foreground mt-1 text-xs">
						Preview the header options above.
					</p>
					<div className="mt-3 grid gap-2">
						{variants.map((variant) => (
							<button
								key={variant.id}
								type="button"
								onClick={() => applyVariant(variant.id)}
								aria-pressed={selected === variant.id}
								className="hover:bg-secondary aria-pressed:border-primary aria-pressed:bg-primary/10 flex min-h-14 items-center justify-between rounded-xl border px-3 text-left transition-colors"
							>
								<span>
									<span className="block text-sm font-semibold">
										{variant.label}
									</span>
									<span className="text-muted-foreground block text-xs">
										{variant.detail}
									</span>
								</span>
								{selected === variant.id && (
									<Check className="text-primary size-4" />
								)}
							</button>
						))}
					</div>
					<p className="text-muted-foreground mt-3 text-[11px]">
						Playground preview only; selection resets on reload.
					</p>
				</aside>
			)}
			<style>{`
				header.site-header[data-nav-variant="search"] nav[aria-label="Main"] { display:none; }
				header.site-header[data-nav-variant="search"] .header-search { box-shadow:0 0 0 2px color-mix(in oklch, var(--primary) 22%, transparent); }
				header.site-header[data-nav-variant="editorial"] nav[aria-label="Main"] a { border-radius:0; padding-inline:.85rem; }
				header.site-header[data-nav-variant="editorial"] nav[aria-label="Main"] a[aria-current="page"] { background:transparent; color:var(--primary); box-shadow:inset 0 -2px var(--primary); }
			`}</style>
		</>
	);
}
