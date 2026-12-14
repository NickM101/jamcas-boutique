"use client";

import { Label } from "@jamcas-boutique/ui/components/label";
import { cn } from "@jamcas-boutique/ui/lib/utils";

import { uniqueColours, uniqueSizes } from "@/lib/catalogue";

export type SelectorVariant = {
	id: string;
	size: string | null;
	colour: string | null;
	active: boolean;
	availability: { available: number } | null;
};

export type SelectorBranch = {
	id: string;
	name: string;
};

type VariantBranchSelectorProps = {
	variants: SelectorVariant[];
	branches: SelectorBranch[];
	branchId: string | undefined;
	onBranchChange: (branchId: string) => void;
	size: string | undefined;
	onSizeChange: (size: string) => void;
	colour: string | undefined;
	onColourChange: (colour: string) => void;
	/** True while availability for the selected branch is being refetched. */
	isCheckingAvailability?: boolean;
};

const chipClass = cn(
	"border-border bg-background inline-flex min-h-11 min-w-11 items-center justify-center border px-3 text-sm transition-colors",
	"hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
	"aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary",
);

export function VariantBranchSelector({
	variants,
	branches,
	branchId,
	onBranchChange,
	size,
	onSizeChange,
	colour,
	onColourChange,
	isCheckingAvailability = false,
}: VariantBranchSelectorProps) {
	const activeVariants = variants.filter((variant) => variant.active);
	const sizes = uniqueSizes(activeVariants);
	const colours = uniqueColours(activeVariants);
	const selectedVariant = activeVariants.find(
		(variant) => variant.size === size && variant.colour === colour,
	);
	const branch = branches.find((item) => item.id === branchId);
	const availability = selectedVariant?.availability;

	let availabilityText = "Choose a size and colour to see availability.";
	if (selectedVariant && !branch) {
		availabilityText = "Choose a branch to see availability.";
	} else if (selectedVariant && branch) {
		availabilityText =
			availability && availability.available > 0
				? `${availability.available} available at ${branch.name}`
				: `Out of stock at ${branch.name}`;
	}
	if (isCheckingAvailability) {
		availabilityText = "Checking availability…";
	}

	return (
		<div className="space-y-4">
			{sizes.length > 0 && (
				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">Size</legend>
					<div className="flex flex-wrap gap-2">
						{sizes.map((option) => (
							<button
								key={option}
								type="button"
								aria-pressed={option === size}
								className={chipClass}
								onClick={() => onSizeChange(option)}
							>
								{option}
							</button>
						))}
					</div>
				</fieldset>
			)}

			{colours.length > 0 && (
				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">Colour</legend>
					<div className="flex flex-wrap gap-2">
						{colours.map((option) => (
							<button
								key={option}
								type="button"
								aria-pressed={option === colour}
								className={chipClass}
								onClick={() => onColourChange(option)}
							>
								{option}
							</button>
						))}
					</div>
				</fieldset>
			)}

			<div className="space-y-2">
				<Label htmlFor="branch-select">Branch</Label>
				<select
					id="branch-select"
					value={branchId ?? ""}
					disabled={branches.length === 0}
					onChange={(event) => onBranchChange(event.target.value)}
					className="border-input bg-background focus-visible:ring-ring h-11 w-full border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
				>
					{branches.length === 0 && <option value="">Loading branches…</option>}
					{branches.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
				</select>
			</div>

			<p role="status" className="text-muted-foreground text-sm">
				{availabilityText}
			</p>
		</div>
	);
}
