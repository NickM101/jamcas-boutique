"use client";

import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { useTRPC } from "@/utils/trpc";

type NavbarFiltersProps = {
	/** Called after navigation, e.g. to close the mobile menu. */
	onApplied?: () => void;
};

/**
 * The storefront filter form that lives in the second navbar. Applying it
 * always lands on /shop, so the home page stays editorial and every result
 * set has a shareable URL.
 */
export function NavbarFilters({ onApplied }: NavbarFiltersProps) {
	const trpc = useTRPC();
	const router = useRouter();
	const uid = useId();
	const searchId = `${uid}-search`;
	const categoryId = `${uid}-category`;
	const occasions = useQuery(trpc.catalogue.listOccasions.queryOptions());
	const categories = useQuery(trpc.catalogue.listCategories.queryOptions());

	const [search, setSearch] = useState("");
	const [occasion, setOccasion] = useState("");
	const [category, setCategory] = useState("");

	const apply = (next?: {
		search?: string;
		occasion?: string;
		category?: string;
	}) => {
		const values = {
			search: next?.search ?? search,
			occasion: next?.occasion ?? occasion,
			category: next?.category ?? category,
		};
		const params = new URLSearchParams();
		for (const [key, value] of Object.entries(values)) {
			const trimmed = value.trim();
			if (trimmed) {
				params.set(key, trimmed);
			}
		}
		router.push(
			(params.size ? `/shop?${params.toString()}` : "/shop") as Route,
		);
		onApplied?.();
	};

	const chipClass =
		"inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold transition-colors aria-pressed:bg-primary aria-pressed:text-primary-foreground bg-secondary text-secondary-foreground hover:bg-muted";

	return (
		<form
			className="w-full space-y-3 p-4"
			onSubmit={(event) => {
				event.preventDefault();
				apply();
			}}
		>
			<div>
				<label htmlFor={searchId} className="sr-only">
					Search the catalogue
				</label>
				<div className="bg-muted focus-within:ring-ring flex min-h-10 items-center rounded-full px-3 focus-within:ring-2">
					<Search
						aria-hidden="true"
						className="text-muted-foreground mr-2 size-4 shrink-0"
					/>
					<input
						id={searchId}
						type="search"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder="Search dresses, blouses, style numbers…"
						className="placeholder:text-muted-foreground h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
					/>
				</div>
			</div>

			<fieldset className="space-y-2">
				<legend className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
					Occasion
				</legend>
				<div className="flex flex-wrap gap-1.5">
					<button
						type="button"
						aria-pressed={!occasion}
						className={chipClass}
						onClick={() => setOccasion("")}
					>
						All
					</button>
					{occasions.data?.map((item) => (
						<button
							key={item.slug}
							type="button"
							aria-pressed={occasion === item.slug}
							className={chipClass}
							onClick={() =>
								setOccasion((current) =>
									current === item.slug ? "" : item.slug,
								)
							}
						>
							{item.name}
						</button>
					))}
				</div>
			</fieldset>

			<div className="flex items-center gap-2">
				<label htmlFor={categoryId} className="text-sm">
					Category
				</label>
				<select
					id={categoryId}
					value={category}
					onChange={(event) => setCategory(event.target.value)}
					className="border-input bg-background focus-visible:ring-ring h-9 min-w-0 flex-1 border px-2.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
				>
					<option value="">All categories</option>
					{categories.data?.map((item) => (
						<option key={item.slug} value={item.slug}>
							{item.name}
						</option>
					))}
				</select>
			</div>

			<div className="flex items-center justify-between gap-2 pt-1">
				<button
					type="button"
					onClick={() => {
						setSearch("");
						setOccasion("");
						setCategory("");
					}}
					className="text-muted-foreground hover:text-foreground text-xs font-medium underline-offset-4 hover:underline"
				>
					Clear
				</button>
				<button
					type="submit"
					className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold transition-colors"
				>
					Apply filters
				</button>
			</div>
		</form>
	);
}
