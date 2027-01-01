"use client";

import { useId, useState } from "react";

import { Drawer } from "@/components/store/drawer";

type Unit = "cm" | "in";

type Range = readonly [min: number, max: number];

type GuideRow = {
	size: string;
	bust: Range;
	waist: Range;
	hip: Range;
};

/** Body measurements in centimetres; the drawer converts for display. */
const SIZE_GUIDE: GuideRow[] = [
	{ size: "S", bust: [82, 86], waist: [64, 68], hip: [90, 94] },
	{ size: "M", bust: [87, 91], waist: [69, 73], hip: [95, 99] },
	{ size: "L", bust: [92, 97], waist: [74, 79], hip: [100, 105] },
	{ size: "XL", bust: [98, 103], waist: [80, 85], hip: [106, 111] },
];

const MEASUREMENTS = [
	{
		key: "bust",
		label: "Bust",
		description: "Across the chest, just below the arm seam.",
	},
	{
		key: "waist",
		label: "Waist",
		description: "From side to side, at the narrowest point.",
	},
	{
		key: "hip",
		label: "Hip",
		description: "From side to side, at the widest point.",
	},
] as const satisfies ReadonlyArray<{
	key: keyof Omit<GuideRow, "size">;
	label: string;
	description: string;
}>;

export function formatMeasurementRange([min, max]: Range, unit: Unit): string {
	if (unit === "cm") {
		return `${min}–${max}`;
	}
	const toInches = (cm: number) => Math.round((cm / 2.54) * 10) / 10;
	return `${toInches(min)}–${toInches(max)}`;
}

function UnitToggle({
	unit,
	onChange,
}: {
	unit: Unit;
	onChange: (unit: Unit) => void;
}) {
	return (
		<fieldset className="flex items-center gap-1 text-sm">
			<legend className="sr-only">Measurement unit</legend>
			{(["cm", "in"] as const).map((option) => (
				<button
					key={option}
					type="button"
					aria-pressed={unit === option}
					onClick={() => onChange(option)}
					className="focus-visible:ring-ring aria-pressed:border-foreground min-h-9 border-b-2 border-transparent px-2 font-medium uppercase focus-visible:ring-2 focus-visible:outline-none"
				>
					{option}
				</button>
			))}
		</fieldset>
	);
}

function HowToMeasureDiagram() {
	const titleId = useId();

	return (
		<svg
			viewBox="0 0 220 280"
			role="img"
			aria-labelledby={titleId}
			className="text-foreground bg-muted h-auto w-full max-w-60"
		>
			<title id={titleId}>
				Dress diagram showing where to measure bust, waist and hip
			</title>
			<g
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinejoin="round"
			>
				<path d="M82 26 L64 60 L72 112 L48 252 L172 252 L148 112 L156 60 L138 26" />
				<path d="M82 26 C94 40 126 40 138 26" />
			</g>
			<g
				stroke="currentColor"
				strokeWidth="1"
				strokeDasharray="3 3"
				opacity="0.8"
			>
				<line x1="58" y1="80" x2="162" y2="80" />
				<line x1="70" y1="120" x2="150" y2="120" />
				<line x1="58" y1="164" x2="162" y2="164" />
			</g>
			<g fill="currentColor">
				<rect x="55" y="77" width="6" height="6" />
				<rect x="159" y="77" width="6" height="6" />
				<rect x="67" y="117" width="6" height="6" />
				<rect x="147" y="117" width="6" height="6" />
				<rect x="55" y="161" width="6" height="6" />
				<rect x="159" y="161" width="6" height="6" />
			</g>
			<g
				className="fill-background stroke-current"
				strokeWidth="1"
				fontSize="11"
				textAnchor="middle"
			>
				<circle cx="110" cy="80" r="10" />
				<circle cx="110" cy="120" r="10" />
				<circle cx="110" cy="164" r="10" />
			</g>
			<g fill="currentColor" fontSize="11" textAnchor="middle">
				<text x="110" y="84">
					1
				</text>
				<text x="110" y="124">
					2
				</text>
				<text x="110" y="168">
					3
				</text>
			</g>
		</svg>
	);
}

function MeasurementsGuide({ selectedSize }: { selectedSize?: string }) {
	const [unit, setUnit] = useState<Unit>("cm");

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between gap-3">
				<p className="text-sm font-medium">Body measurements</p>
				<UnitToggle unit={unit} onChange={setUnit} />
			</div>

			<div className="overflow-x-auto">
				<table className="w-full min-w-72 border-collapse text-sm">
					<caption className="sr-only">
						Body measurements in {unit === "cm" ? "centimetres" : "inches"} by
						size
					</caption>
					<thead>
						<tr className="border-b text-left">
							<th scope="col" className="p-2" />
							{SIZE_GUIDE.map((row) => (
								<th
									key={row.size}
									scope="col"
									aria-current={row.size === selectedSize ? "true" : undefined}
									className="aria-current:bg-primary/10 aria-current:text-foreground p-2 text-center font-medium"
								>
									{row.size}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{MEASUREMENTS.map((measurement) => (
							<tr key={measurement.key} className="border-b last:border-0">
								<th scope="row" className="p-2 text-left font-medium">
									{measurement.label}
								</th>
								{SIZE_GUIDE.map((row) => (
									<td
										key={row.size}
										className="aria-[current=true]:bg-primary/10 p-2 text-center tabular-nums"
										aria-current={
											row.size === selectedSize ? "true" : undefined
										}
									>
										{formatMeasurementRange(row[measurement.key], unit)}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<p className="text-muted-foreground text-sm">
				These are body measurements. If you are between sizes, choose the larger
				size for a relaxed fit.
			</p>

			{selectedSize && !SIZE_GUIDE.some((row) => row.size === selectedSize) ? (
				<p className="text-muted-foreground text-sm">
					Size {selectedSize} is not in this guide. Ask us at the counter for
					fit help.
				</p>
			) : null}

			<section aria-labelledby="how-to-measure-heading" className="space-y-4">
				<h3 id="how-to-measure-heading" className="text-sm font-semibold">
					How to measure
				</h3>
				<HowToMeasureDiagram />
				<ol className="space-y-3">
					{MEASUREMENTS.map((measurement, index) => (
						<li key={measurement.key} className="flex gap-3 text-sm">
							<span className="border-border flex size-6 shrink-0 items-center justify-center border text-xs font-semibold">
								{index + 1}
							</span>
							<span>
								<span className="font-medium">{measurement.label}</span>
								<span className="text-muted-foreground block">
									{measurement.description}
								</span>
							</span>
						</li>
					))}
				</ol>
			</section>

			<p className="text-muted-foreground text-xs">
				Accessories are one size. For help choosing a size, ask us at the
				counter before your fitting.
			</p>
		</div>
	);
}

type MeasurementsDrawerProps = {
	open: boolean;
	onClose: () => void;
	selectedSize?: string;
};

/** Fit and measurement guidance, moved off the product page into a drawer. */
export function MeasurementsDrawer({
	open,
	onClose,
	selectedSize,
}: MeasurementsDrawerProps) {
	return (
		<Drawer
			open={open}
			onClose={onClose}
			title="Measurements"
			description="Find your size with our fit guide."
		>
			<MeasurementsGuide selectedSize={selectedSize} />
		</Drawer>
	);
}
