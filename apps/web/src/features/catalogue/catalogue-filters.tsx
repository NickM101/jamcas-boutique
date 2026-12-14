"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { cn } from "@jamcas-boutique/ui/lib/utils";

import type { CatalogueFiltersValue } from "@/lib/catalogue";

type FilterOption = { slug: string; name: string };

type CatalogueFiltersProps = {
	value: CatalogueFiltersValue;
	occasions?: FilterOption[];
	categories?: FilterOption[];
	onChange: (next: CatalogueFiltersValue) => void;
	onClear?: () => void;
};

const chipClass = cn(
	"border-border bg-background inline-flex min-h-11 items-center justify-center border px-4 text-sm transition-colors sm:min-h-9",
	"hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
	"aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary",
);

export function CatalogueFilters({
	value,
	occasions,
	categories,
	onChange,
	onClear,
}: CatalogueFiltersProps) {
	const hasFilters = Boolean(value.search || value.occasion || value.category);

	return (
		<div className="space-y-4">
			<search aria-label="Catalogue search">
				<form
					className="flex items-center gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						const data = new FormData(event.currentTarget);
						onChange({
							...value,
							search: String(data.get("search") ?? "").trim(),
						});
					}}
				>
					<Label htmlFor="catalogue-search" className="sr-only">
						Search the catalogue
					</Label>
					<Input
						key={value.search}
						id="catalogue-search"
						name="search"
						type="search"
						defaultValue={value.search}
						placeholder="Search dresses, blouses, style numbers…"
						className="h-11 flex-1 text-sm"
					/>
					<Button type="submit" className="h-11 px-4">
						Search
					</Button>
				</form>
			</search>

			{occasions && occasions.length > 0 && (
				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">Occasion</legend>
					<div className="flex flex-wrap gap-2">
						<button
							type="button"
							aria-pressed={!value.occasion}
							className={chipClass}
							onClick={() => onChange({ ...value, occasion: "" })}
						>
							All occasions
						</button>
						{occasions.map((occasion) => (
							<button
								key={occasion.slug}
								type="button"
								aria-pressed={value.occasion === occasion.slug}
								className={chipClass}
								onClick={() =>
									onChange({
										...value,
										occasion:
											value.occasion === occasion.slug ? "" : occasion.slug,
									})
								}
							>
								{occasion.name}
							</button>
						))}
					</div>
				</fieldset>
			)}

			{categories && categories.length > 0 && (
				<div className="flex flex-wrap items-center gap-3">
					<Label htmlFor="category-filter">Category</Label>
					<select
						id="category-filter"
						value={value.category}
						onChange={(event) =>
							onChange({ ...value, category: event.target.value })
						}
						className="border-input bg-background focus-visible:ring-ring h-11 min-w-40 border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
					>
						<option value="">All categories</option>
						{categories.map((category) => (
							<option key={category.slug} value={category.slug}>
								{category.name}
							</option>
						))}
					</select>
				</div>
			)}

			{hasFilters && onClear && (
				<Button type="button" variant="ghost" onClick={onClear}>
					Clear filters
				</Button>
			)}
		</div>
	);
}
