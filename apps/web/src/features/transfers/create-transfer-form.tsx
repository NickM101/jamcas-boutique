"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useId, useRef, useState } from "react";

import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatVariant } from "@/app/staff/_lib/format";

import type {
	BranchOption,
	CreateTransferValues,
	SourceVariant,
} from "./types";
import { useSourceUnits } from "./use-transfers";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1 disabled:opacity-50";

type ItemDraft = {
	key: string;
	variantId: string;
	quantity: string;
	/** Selected IN_STOCK unit ids for a SERIALIZED variant. */
	unitIds: string[];
};

type FormErrors = {
	branches?: string;
	items?: string;
};

/**
 * In-stock unit checklist for one serialized transfer line. The hook is
 * scoped to this component so each line can load its own units.
 */
function SerializedUnitPicker({
	branchId,
	variantId,
	selected,
	onChange,
}: {
	branchId: string | null;
	variantId: string;
	selected: string[];
	onChange: (unitIds: string[]) => void;
}) {
	const units = useSourceUnits(branchId, variantId);

	if (units.isPending) {
		return <p className="text-muted-foreground text-xs">Loading units…</p>;
	}
	if (units.error) {
		return (
			<p className="text-destructive text-xs">{getErrorMessage(units.error)}</p>
		);
	}

	const available = units.data?.items ?? [];
	if (available.length === 0) {
		return (
			<p className="text-muted-foreground text-xs">
				No in-stock units for this variant at the source branch.
			</p>
		);
	}

	return (
		<fieldset className="space-y-1">
			<legend className="text-sm font-medium">Units to transfer</legend>
			<p className="text-muted-foreground text-xs">
				The quantity follows the number of selected units.
			</p>
			<div className="max-h-56 space-y-1 overflow-y-auto">
				{available.map((unit) => {
					const checkboxId = `unit-${variantId}-${unit.id}`;
					return (
						<label
							key={unit.id}
							htmlFor={checkboxId}
							className="flex min-h-11 items-center gap-2 border px-2 text-xs"
						>
							<input
								id={checkboxId}
								type="checkbox"
								checked={selected.includes(unit.id)}
								onChange={(event) =>
									onChange(
										event.target.checked
											? [...selected, unit.id]
											: selected.filter((id) => id !== unit.id),
									)
								}
								className="size-4"
							/>
							<span className="font-mono">{unit.serial}</span>
							{unit.manufacturerCode ? (
								<span className="text-muted-foreground">
									{unit.manufacturerCode}
								</span>
							) : null}
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}

type CreateTransferFormProps = {
	branches: BranchOption[];
	fromBranchId: string | null;
	toBranchId: string | null;
	onFromBranchChange: (branchId: string) => void;
	onToBranchChange: (branchId: string) => void;
	sourceVariants: SourceVariant[];
	sourceLoading: boolean;
	sourceError: unknown;
	onSubmit: (values: CreateTransferValues) => void;
	isPending: boolean;
	error: unknown;
};

export function CreateTransferForm({
	branches,
	fromBranchId,
	toBranchId,
	onFromBranchChange,
	onToBranchChange,
	sourceVariants,
	sourceLoading,
	sourceError,
	onSubmit,
	isPending,
	error,
}: CreateTransferFormProps) {
	const id = useId();
	const nextKey = useRef(1);
	const [items, setItems] = useState<ItemDraft[]>([
		{ key: "item-0", variantId: "", quantity: "1", unitIds: [] },
	]);
	const [errors, setErrors] = useState<FormErrors>({});

	function blankItem(): ItemDraft {
		const key = `item-${nextKey.current}`;
		nextKey.current += 1;
		return { key, variantId: "", quantity: "1", unitIds: [] };
	}

	function handleFromChange(value: string) {
		onFromBranchChange(value);
		setItems([blankItem()]);
		setErrors({});
	}

	function updateItem(key: string, patch: Partial<ItemDraft>) {
		setItems((current) =>
			current.map((item) => (item.key === key ? { ...item, ...patch } : item)),
		);
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const nextErrors: FormErrors = {};
		if (!fromBranchId || !toBranchId) {
			nextErrors.branches = "Choose both branches.";
		} else if (fromBranchId === toBranchId) {
			nextErrors.branches = "Source and destination branches must differ.";
		}

		if (items.some((item) => !item.variantId)) {
			nextErrors.items = "Choose a variant for every line.";
		} else {
			const variantIds = items.map((item) => item.variantId);
			if (new Set(variantIds).size !== variantIds.length) {
				nextErrors.items = "Each variant may appear only once.";
			} else {
				for (const item of items) {
					const source = sourceVariants.find(
						(variant) => variant.variantId === item.variantId,
					);
					if (source?.trackingMode === "SERIALIZED") {
						if (item.unitIds.length === 0) {
							nextErrors.items =
								"Choose at least one unit for every serialized line.";
							break;
						}
					} else {
						const quantity = Number(item.quantity);
						if (!Number.isInteger(quantity) || quantity <= 0) {
							nextErrors.items = "Quantities must be positive whole numbers.";
							break;
						}
					}
				}
			}
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0 || !fromBranchId || !toBranchId) {
			return;
		}

		onSubmit({
			fromBranchId,
			toBranchId,
			items: items.map((item) => {
				const source = sourceVariants.find(
					(variant) => variant.variantId === item.variantId,
				);
				if (source?.trackingMode === "SERIALIZED") {
					return {
						variantId: item.variantId,
						quantity: item.unitIds.length,
						unitIds: item.unitIds,
					};
				}
				return {
					variantId: item.variantId,
					quantity: Number(item.quantity),
				};
			}),
		});
	}

	return (
		<form onSubmit={handleSubmit} className="space-y-4 border p-4" noValidate>
			<div>
				<h2 className="text-lg font-semibold">New transfer</h2>
				<p className="text-muted-foreground text-sm">
					Stock stays at the source until dispatch, and reaches the destination
					only after receipt.
				</p>
			</div>

			<div className="grid gap-4 sm:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor={`${id}-from`} className="text-sm">
						From branch
					</Label>
					<select
						id={`${id}-from`}
						value={fromBranchId ?? ""}
						onChange={(event) => handleFromChange(event.target.value)}
						className={SELECT_CLASS}
					>
						<option value="">Select source…</option>
						{branches.map((branch) => (
							<option key={branch.id} value={branch.id}>
								{branch.name}
							</option>
						))}
					</select>
				</div>

				<div className="space-y-2">
					<Label htmlFor={`${id}-to`} className="text-sm">
						To branch
					</Label>
					<select
						id={`${id}-to`}
						value={toBranchId ?? ""}
						onChange={(event) => {
							onToBranchChange(event.target.value);
							setErrors({});
						}}
						className={SELECT_CLASS}
					>
						<option value="">Select destination…</option>
						{branches.map((branch) => (
							<option key={branch.id} value={branch.id}>
								{branch.name}
							</option>
						))}
					</select>
				</div>
			</div>

			{errors.branches ? (
				<p className="text-destructive text-xs">{errors.branches}</p>
			) : null}

			<div className="space-y-3">
				{items.map((item, index) => {
					const variantSelectId = `${id}-variant-${item.key}`;
					const quantityId = `${id}-quantity-${item.key}`;
					const selectedElsewhere = new Set(
						items
							.filter((other) => other.key !== item.key)
							.map((other) => other.variantId)
							.filter(Boolean),
					);
					const source = sourceVariants.find(
						(variant) => variant.variantId === item.variantId,
					);
					const serialized = source?.trackingMode === "SERIALIZED";

					return (
						<div key={item.key} className="space-y-2 border p-2">
							<div className="grid gap-2 sm:grid-cols-[1fr_6rem_auto] sm:items-end">
								<div className="space-y-2">
									<Label htmlFor={variantSelectId} className="text-sm">
										Variant for line {index + 1}
									</Label>
									<select
										id={variantSelectId}
										value={item.variantId}
										onChange={(event) =>
											updateItem(item.key, {
												variantId: event.target.value,
												unitIds: [],
											})
										}
										className={SELECT_CLASS}
									>
										<option value="">
											{sourceLoading
												? "Loading variants…"
												: sourceVariants.length === 0
													? "No variants with stock at this branch"
													: "Select a variant…"}
										</option>
										{sourceVariants.map((variant) => (
											<option
												key={variant.variantId}
												value={variant.variantId}
												disabled={selectedElsewhere.has(variant.variantId)}
											>
												{variant.sku} · {variant.productName} ·{" "}
												{formatVariant(variant.size, variant.colour)} ·{" "}
												{variant.available} available
												{variant.trackingMode === "SERIALIZED"
													? " · serialized"
													: ""}
											</option>
										))}
									</select>
								</div>

								{serialized ? (
									<div className="space-y-2">
										<span className="text-sm font-medium">Units</span>
										<p className="flex h-11 items-center tabular-nums">
											{item.unitIds.length} selected
										</p>
									</div>
								) : (
									<div className="space-y-2">
										<Label htmlFor={quantityId} className="text-sm">
											Qty {index + 1}
										</Label>
										<Input
											id={quantityId}
											type="number"
											min={1}
											step={1}
											inputMode="numeric"
											value={item.quantity}
											onChange={(event) =>
												updateItem(item.key, {
													quantity: event.target.value,
												})
											}
											className="h-11"
										/>
									</div>
								)}

								<Button
									type="button"
									variant="outline"
									className="min-h-11"
									onClick={() =>
										setItems((current) =>
											current.filter((other) => other.key !== item.key),
										)
									}
									disabled={items.length === 1}
									aria-label={`Remove item ${index + 1}`}
								>
									Remove
								</Button>
							</div>

							{serialized ? (
								<SerializedUnitPicker
									branchId={fromBranchId}
									variantId={item.variantId}
									selected={item.unitIds}
									onChange={(unitIds) => updateItem(item.key, { unitIds })}
								/>
							) : null}
						</div>
					);
				})}

				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={() => setItems((current) => [...current, blankItem()])}
				>
					Add item
				</Button>
			</div>

			{errors.items ? (
				<p className="text-destructive text-xs">{errors.items}</p>
			) : null}

			{sourceError ? (
				<p className="text-destructive text-xs">
					{getErrorMessage(sourceError)}
				</p>
			) : null}

			{error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{getErrorMessage(error)}
				</p>
			) : null}

			<Button
				type="submit"
				className="min-h-11 w-full sm:w-auto"
				disabled={isPending}
			>
				{isPending ? "Creating…" : "Create transfer"}
			</Button>
		</form>
	);
}
