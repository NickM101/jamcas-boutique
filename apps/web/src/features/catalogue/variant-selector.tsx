"use client";

import { cn } from "@jamcas-boutique/ui/lib/utils";
import { Bell } from "lucide-react";

import { uniqueColours } from "@/lib/catalogue";
import { colourSwatch } from "@/lib/colour";

export type SelectorVariant = {
	id: string;
	size: string | null;
	colour: string | null;
	active: boolean;
	availability: { available: number } | null;
};

type VariantSelectorProps = {
	variants: SelectorVariant[];
	size: string | undefined;
	onSizeChange: (size: string) => void;
	colour: string | undefined;
	onColourChange: (colour: string) => void;
	/** Opens the measurement guide. */
	onMeasurements?: () => void;
	/** Opens the "notify me" drawer for an out-of-stock size. */
	onNotifySize?: (size: string) => void;
	/** True while availability for the selected variant is being refetched. */
	isCheckingAvailability?: boolean;
};

/**
 * Sizes the storefront always offers as a choice. The backoffice controls what
 * actually exists through variants and stock; a size with no stock is shown
 * struck through with a bell so the customer can ask to be notified.
 */
export const SIZE_SCALE = ["XXS", "XS", "S", "M", "L", "XL", "XXL"] as const;

/** The standard scale first, then any other sizes the product really has. */
export function sizeOptions(sizes: string[]): string[] {
	const known = new Set(SIZE_SCALE);
	return [
		...SIZE_SCALE,
		...sizes.filter((size) => !known.has(size as (typeof SIZE_SCALE)[number])),
	];
}

const tileClass = cn(
	"flex min-h-16 flex-col items-center justify-center gap-1 border-r border-b p-1 text-sm transition-colors",
	"focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
	"aria-pressed:bg-primary aria-pressed:text-primary-foreground",
);

/** Size tiles with live stock, plus colour swatches. */
export function VariantSelector({
	variants,
	size,
	onSizeChange,
	colour,
	onColourChange,
	onMeasurements,
	onNotifySize,
	isCheckingAvailability = false,
}: VariantSelectorProps) {
	const activeVariants = variants.filter((variant) => variant.active);
	const colours = uniqueColours(activeVariants);
	const actualSizes = [
		...new Set(
			activeVariants.flatMap((variant) => (variant.size ? [variant.size] : [])),
		),
	];
	const standardScale = SIZE_SCALE as readonly string[];
	// A garment gets the full XXS–XXL scale; a one-size accessory (hat, clutch)
	// only gets the sizes it actually has, so it never shows seven bells.
	const sizes = actualSizes.some((size) => standardScale.includes(size))
		? sizeOptions(actualSizes)
		: actualSizes;

	function stockForSize(option: string) {
		const variant = activeVariants.find(
			(variant) =>
				variant.size === option &&
				(colour === undefined || variant.colour === colour),
		);
		return variant?.availability?.available ?? 0;
	}

	return (
		<div className="space-y-5">
			{colours.length > 0 && (
				<fieldset className="space-y-2">
					<legend className="text-sm font-medium">Colour</legend>
					<div className="flex flex-wrap items-center gap-2">
						{colours.map((option) => (
							<button
								key={option}
								type="button"
								aria-label={option}
								aria-pressed={option === colour}
								onClick={() => onColourChange(option)}
								className={cn(
									"ring-border focus-visible:ring-ring size-8 rounded-full ring-1 transition-shadow ring-inset focus-visible:ring-2 focus-visible:outline-none",
									option === colour &&
										"ring-foreground ring-offset-background ring-2 ring-offset-2",
								)}
								style={{ backgroundColor: colourSwatch(option) }}
							/>
						))}
					</div>
				</fieldset>
			)}

			<fieldset className="space-y-2">
				<legend className="sr-only">Size</legend>
				<div className="flex items-baseline justify-between gap-3">
					<p aria-hidden="true" className="text-sm font-medium">
						Size
					</p>
					{onMeasurements ? (
						<button
							type="button"
							onClick={onMeasurements}
							className="text-muted-foreground hover:text-foreground focus-visible:ring-ring text-xs font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
						>
							Size guide
						</button>
					) : null}
				</div>
				{sizes.length > 0 ? (
					<div className="border-t border-l">
						<div className="grid grid-cols-4 xl:grid-cols-7">
							{sizes.map((option) => {
								const available = stockForSize(option);
								const unavailable = available < 1;

								return (
									<button
										key={option}
										type="button"
										aria-pressed={option === size}
										aria-label={option}
										aria-describedby={`size-${option}-stock`}
										onClick={() =>
											unavailable
												? onNotifySize?.(option)
												: onSizeChange(option)
										}
										className={cn(
											tileClass,
											unavailable && "text-muted-foreground",
										)}
									>
										<span
											className={cn(
												"font-medium",
												unavailable && "line-through",
											)}
										>
											{option}
										</span>
										{unavailable ? (
											<>
												<Bell aria-hidden="true" className="size-3.5" />
												<span id={`size-${option}-stock`} className="sr-only">
													Out of stock
												</span>
											</>
										) : (
											<span
												id={`size-${option}-stock`}
												className="text-[11px] leading-none"
											>
												{available} left
											</span>
										)}
									</button>
								);
							})}
						</div>
					</div>
				) : null}
				{isCheckingAvailability ? (
					<p role="status" className="text-muted-foreground text-xs">
						Checking availability…
					</p>
				) : null}
			</fieldset>
		</div>
	);
}
