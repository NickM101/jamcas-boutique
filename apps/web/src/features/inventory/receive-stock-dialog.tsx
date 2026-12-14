"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatVariant } from "@/app/staff/_lib/format";

import type { InventoryRow, ReceiveStockValues } from "./types";

type FieldErrors = {
	quantity?: string;
	reference?: string;
	note?: string;
};

type ReceiveStockDialogProps = {
	open: boolean;
	row: InventoryRow | null;
	onClose: () => void;
	onSubmit: (values: ReceiveStockValues) => void;
	isPending: boolean;
	error: unknown;
};

export function ReceiveStockDialog({
	open,
	row,
	onClose,
	onSubmit,
	isPending,
	error,
}: ReceiveStockDialogProps) {
	const formId = useId();
	const quantityId = useId();
	const referenceId = useId();
	const noteId = useId();

	const [quantity, setQuantity] = useState("");
	const [reference, setReference] = useState("");
	const [note, setNote] = useState("");
	const [errors, setErrors] = useState<FieldErrors>({});

	const quantityNumber = Number(quantity);

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const nextErrors: FieldErrors = {};
		if (
			quantity.trim() === "" ||
			!Number.isInteger(quantityNumber) ||
			quantityNumber <= 0
		) {
			nextErrors.quantity = "Enter a positive whole number.";
		}
		if (reference.trim() === "") {
			nextErrors.reference = "An external reference is required.";
		} else if (reference.trim().length > 120) {
			nextErrors.reference = "Reference must be 120 characters or fewer.";
		}
		if (note.length > 500) {
			nextErrors.note = "Note must be 500 characters or fewer.";
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		onSubmit({
			quantity: quantityNumber,
			reference: reference.trim(),
			note: note.trim() === "" ? undefined : note.trim(),
		});
	}

	return (
		<Dialog
			open={open}
			title="Receive stock"
			description={
				row
					? `${row.productName} · ${row.sku} · ${formatVariant(row.size, row.colour)}`
					: undefined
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
						{isPending ? "Receiving…" : "Receive stock"}
					</Button>
				</>
			}
		>
			{row ? (
				<p className="text-muted-foreground mb-4 text-sm">
					On hand {row.quantityOnHand} · available {row.available}
				</p>
			) : null}

			<form
				id={formId}
				onSubmit={handleSubmit}
				className="space-y-4"
				noValidate
			>
				<div className="space-y-2">
					<Label htmlFor={quantityId} className="text-sm">
						Quantity received
					</Label>
					<Input
						id={quantityId}
						data-autofocus
						type="number"
						step={1}
						min={1}
						inputMode="numeric"
						value={quantity}
						onChange={(event) => setQuantity(event.target.value)}
						aria-invalid={Boolean(errors.quantity)}
						aria-describedby={
							errors.quantity ? `${quantityId}-error` : undefined
						}
						className="h-11"
						placeholder="e.g. 6"
					/>
					{errors.quantity ? (
						<p id={`${quantityId}-error`} className="text-destructive text-xs">
							{errors.quantity}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={referenceId} className="text-sm">
						External reference
					</Label>
					<Input
						id={referenceId}
						value={reference}
						onChange={(event) => setReference(event.target.value)}
						maxLength={120}
						aria-invalid={Boolean(errors.reference)}
						aria-describedby={
							errors.reference ? `${referenceId}-error` : undefined
						}
						className="h-11"
						placeholder="Supplier delivery note or invoice"
					/>
					<p className="text-muted-foreground text-xs">
						Recorded on the stock movement for reconciliation.
					</p>
					{errors.reference ? (
						<p id={`${referenceId}-error`} className="text-destructive text-xs">
							{errors.reference}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={noteId} className="text-sm">
						Note (optional)
					</Label>
					<Textarea
						id={noteId}
						value={note}
						onChange={(event) => setNote(event.target.value)}
						maxLength={500}
						aria-invalid={Boolean(errors.note)}
						aria-describedby={errors.note ? `${noteId}-error` : undefined}
						className="min-h-20"
						placeholder="Anything worth remembering about this delivery?"
					/>
					{errors.note ? (
						<p id={`${noteId}-error`} className="text-destructive text-xs">
							{errors.note}
						</p>
					) : null}
				</div>

				{error ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{getErrorMessage(error)}
					</p>
				) : null}
			</form>
		</Dialog>
	);
}
