"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { minorToKesInput } from "@/lib/money";

import { toApiErrorView } from "./errors";
import type { AdminVariant, VariantFormValues } from "./types";
import { parseOptionalKes } from "./validation";

type FieldErrors = {
	sku?: string;
	size?: string;
	colour?: string;
	price?: string;
	cost?: string;
};

type VariantDialogProps = {
	open: boolean;
	/** null means "add variant"; a variant means edit. */
	variant: AdminVariant | null;
	onClose: () => void;
	onSubmit: (values: VariantFormValues) => void;
	isPending: boolean;
	error: unknown;
};

export function VariantDialog({
	open,
	variant,
	onClose,
	onSubmit,
	isPending,
	error,
}: VariantDialogProps) {
	const formId = useId();
	const skuId = useId();
	const sizeId = useId();
	const colourId = useId();
	const priceId = useId();
	const costId = useId();

	const [sku, setSku] = useState(variant?.sku ?? "");
	const [size, setSize] = useState(variant?.size ?? "");
	const [colour, setColour] = useState(variant?.colour ?? "");
	const [price, setPrice] = useState(
		variant?.priceOverrideMinor === null ||
			variant?.priceOverrideMinor === undefined
			? ""
			: minorToKesInput(variant.priceOverrideMinor),
	);
	const [cost, setCost] = useState(
		variant?.costMinor === null || variant?.costMinor === undefined
			? ""
			: minorToKesInput(variant.costMinor),
	);
	const [errors, setErrors] = useState<FieldErrors>({});

	const apiError = error ? toApiErrorView(error) : null;
	const skuConflict = apiError?.code === "CONFLICT";

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const priceResult = parseOptionalKes(price);
		const costResult = parseOptionalKes(cost);
		const nextErrors: FieldErrors = {};

		const trimmedSku = sku.trim();
		if (trimmedSku === "") {
			nextErrors.sku = "Enter the SKU.";
		} else if (trimmedSku.length > 80) {
			nextErrors.sku = "SKU must be 80 characters or fewer.";
		}
		if (size.trim().length > 30) {
			nextErrors.size = "Size must be 30 characters or fewer.";
		}
		if (colour.trim().length > 50) {
			nextErrors.colour = "Colour must be 50 characters or fewer.";
		}
		if (priceResult.error) {
			nextErrors.price = priceResult.error;
		}
		if (costResult.error) {
			nextErrors.cost = costResult.error;
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		onSubmit({
			sku: trimmedSku,
			size: size.trim() === "" ? null : size.trim(),
			colour: colour.trim() === "" ? null : colour.trim(),
			priceOverrideMinor: priceResult.minor,
			costMinor: costResult.minor,
		});
	}

	return (
		<Dialog
			open={open}
			title={variant ? "Edit variant" : "Add variant"}
			description={
				variant
					? `${variant.sku}${variant.active ? "" : " · inactive"}`
					: "Each size/colour combination needs its own unique SKU."
			}
			onClose={onClose}
			closeDisabled={isPending}
			footer={
				<>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onClose}
						disabled={isPending}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						form={formId}
						className="min-h-11"
						disabled={isPending}
					>
						{isPending ? "Saving…" : variant ? "Save variant" : "Add variant"}
					</Button>
				</>
			}
		>
			<form
				id={formId}
				onSubmit={handleSubmit}
				className="space-y-4"
				noValidate
			>
				<div className="space-y-2">
					<Label htmlFor={skuId} className="text-sm">
						SKU
					</Label>
					<Input
						id={skuId}
						data-autofocus
						value={sku}
						onChange={(event) => setSku(event.target.value)}
						maxLength={80}
						placeholder="e.g. JC-DR-001-M-BLK"
						aria-invalid={Boolean(errors.sku) || skuConflict}
						aria-describedby={
							errors.sku || skuConflict ? `${skuId}-error` : undefined
						}
						className="h-11"
					/>
					{errors.sku ? (
						<p id={`${skuId}-error`} className="text-destructive text-xs">
							{errors.sku}
						</p>
					) : skuConflict ? (
						<p id={`${skuId}-error`} className="text-destructive text-xs">
							That SKU is already used by another variant.
						</p>
					) : null}
				</div>

				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor={sizeId} className="text-sm">
							Size
						</Label>
						<Input
							id={sizeId}
							value={size}
							onChange={(event) => setSize(event.target.value)}
							maxLength={30}
							placeholder="e.g. M"
							aria-invalid={Boolean(errors.size)}
							aria-describedby={errors.size ? `${sizeId}-error` : undefined}
							className="h-11"
						/>
						{errors.size ? (
							<p id={`${sizeId}-error`} className="text-destructive text-xs">
								{errors.size}
							</p>
						) : null}
					</div>
					<div className="space-y-2">
						<Label htmlFor={colourId} className="text-sm">
							Colour
						</Label>
						<Input
							id={colourId}
							value={colour}
							onChange={(event) => setColour(event.target.value)}
							maxLength={50}
							placeholder="e.g. Black"
							aria-invalid={Boolean(errors.colour)}
							aria-describedby={errors.colour ? `${colourId}-error` : undefined}
							className="h-11"
						/>
						{errors.colour ? (
							<p id={`${colourId}-error`} className="text-destructive text-xs">
								{errors.colour}
							</p>
						) : null}
					</div>
				</div>

				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor={priceId} className="text-sm">
							Price override (KES)
						</Label>
						<Input
							id={priceId}
							inputMode="decimal"
							value={price}
							onChange={(event) => setPrice(event.target.value)}
							placeholder="Leave empty to use the base price"
							aria-invalid={Boolean(errors.price)}
							aria-describedby={errors.price ? `${priceId}-error` : undefined}
							className="h-11"
						/>
						{errors.price ? (
							<p id={`${priceId}-error`} className="text-destructive text-xs">
								{errors.price}
							</p>
						) : null}
					</div>
					<div className="space-y-2">
						<Label htmlFor={costId} className="text-sm">
							Cost (KES)
						</Label>
						<Input
							id={costId}
							inputMode="decimal"
							value={cost}
							onChange={(event) => setCost(event.target.value)}
							placeholder="What the boutique paid"
							aria-invalid={Boolean(errors.cost)}
							aria-describedby={errors.cost ? `${costId}-error` : undefined}
							className="h-11"
						/>
						{errors.cost ? (
							<p id={`${costId}-error`} className="text-destructive text-xs">
								{errors.cost}
							</p>
						) : null}
					</div>
				</div>

				{apiError ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{apiError.message}
					</p>
				) : null}
			</form>
		</Dialog>
	);
}
