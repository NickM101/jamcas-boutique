"use client";

import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@jamcas-boutique/ui/components/select";
import { X } from "lucide-react";

import {
	CATALOGUE_SORTS,
	type CatalogueFiltersValue,
	parseCatalogueSort,
	SORT_LABELS,
} from "@/lib/catalogue";

type FilterOption = { slug: string; name: string };

type CatalogueToolbarProps = {
	value: CatalogueFiltersValue;
	occasions?: FilterOption[];
	categories?: FilterOption[];
	onChange: (next: CatalogueFiltersValue) => void;
	onClear: () => void;
};

/**
 * Compact toolbar for the shop page: the full filter form lives in the second
 * navbar, so here we only surface active filters, a way to remove them, and
 * the result ordering.
 */
export function CatalogueToolbar({
	value,
	occasions,
	categories,
	onChange,
	onClear,
}: CatalogueToolbarProps) {
	const active = [
		value.search
			? { key: "search" as const, label: `“${value.search}”` }
			: null,
		value.occasion
			? {
					key: "occasion" as const,
					label:
						occasions?.find((occasion) => occasion.slug === value.occasion)
							?.name ?? value.occasion,
				}
			: null,
		value.category
			? {
					key: "category" as const,
					label:
						categories?.find((category) => category.slug === value.category)
							?.name ?? value.category,
				}
			: null,
	].filter((filter) => filter !== null);

	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<div className="flex min-h-9 flex-wrap items-center gap-1.5">
				{active.length === 0 ? (
					<p className="text-muted-foreground text-sm">All pieces</p>
				) : (
					<>
						{active.map((filter) => (
							<button
								key={filter.key}
								type="button"
								onClick={() => onChange({ ...value, [filter.key]: "" })}
								className="bg-secondary text-secondary-foreground hover:bg-muted inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors"
							>
								{filter.label}
								<span aria-hidden="true">
									<X className="size-3.5" />
								</span>
								<span className="sr-only">Remove filter</span>
							</button>
						))}
						<button
							type="button"
							onClick={onClear}
							className="text-muted-foreground hover:text-foreground px-2 text-xs font-medium underline-offset-4 hover:underline"
						>
							Clear all
						</button>
					</>
				)}
			</div>

			<div className="flex items-center gap-2 text-sm">
				<label htmlFor="shop-sort" className="text-muted-foreground">
					Sort
				</label>
				<Select
					items={CATALOGUE_SORTS.map((sort) => ({
						value: sort,
						label: SORT_LABELS[sort],
					}))}
					value={parseCatalogueSort(value.sort)}
					onValueChange={(sort) => {
						if (sort) {
							onChange({ ...value, sort });
						}
					}}
				>
					<SelectTrigger
						id="shop-sort"
						className="h-9 min-w-40 text-sm"
						aria-label="Sort"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{CATALOGUE_SORTS.map((sort) => (
							<SelectItem key={sort} value={sort}>
								{SORT_LABELS[sort]}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		</div>
	);
}
