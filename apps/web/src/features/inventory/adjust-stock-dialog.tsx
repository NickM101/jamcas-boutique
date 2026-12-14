"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatVariant } from "@/app/staff/_lib/format";

import type { AdjustStockValues, InventoryRow } from "./types";

const REASON_CODES = [
	{ value: "STOCKTAKE", label: "Stocktake correction" },
	{ value: "DAMAGED", label: "Damaged" },
	{ value: "MISSING", label: "Missing" },
	{ value: "RETURNED", label: "Returned to stock" },
	{ value: "OTHER", label: "Other (explain in note)" },
] as const;

type FieldErrors = {
	quantityDelta?: string;
	reasonCode?: string;
	note?: string;
};

type AdjustStockDialogProps = {
	open: boolean;
	row: InventoryRow | null;
	onClose: () => void;
	onSubmit: (values: AdjustStockValues) => void;
	isPending: boolean;
	error: unknown;
};

export function AdjustStockDialog({
	open,
	row,
	onClose,
	onSubmit,
	isPending,
	error,
}: AdjustStockDialogProps) {
	const formId = useId();
	const deltaId = useId();
	const reasonId = useId();
	const noteId = useId();

	const [delta, setDelta] = useState("");
	const [reasonCode, setReasonCode] = useState("");
	const [note, setNote] = useState("");
	const [errors, setErrors] = useState<FieldErrors>({});

	const deltaNumber = Number(delta);
	const hasDelta = delta.trim() !== "" && Number.isFinite(deltaNumber);
	const nextOnHand = row && hasDelta ? row.quantityOnHand + deltaNumber : null;
	const belowReserved =
		row && nextOnHand !== null && nextOnHand < row.quantityReserved;
	const negative = nextOnHand !== null && nextOnHand < 0;

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const nextErrors: FieldErrors = {};
		if (delta.trim() === "" || !Number.isInteger(deltaNumber)) {
			nextErrors.quantityDelta = "Enter a whole number (negative to remove).";
		} else if (deltaNumber === 0) {
			nextErrors.quantityDelta = "Adjustment must not be zero.";
		}
		if (!reasonCode) {
			nextErrors.reasonCode = "Choose a reason code.";
		}
		if (note.length > 500) {
			nextErrors.note = "Note must be 500 characters or fewer.";
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		onSubmit({
			quantityDelta: deltaNumber,
			reasonCode,
			note: note.trim() === "" ? undefined : note.trim(),
		});
	}

	return (
		<Dialog
			open={open}
			title="Adjust stock"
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
						{isPending ? "Saving…" : "Save adjustment"}
					</Button>
				</>
			}
		>
			{row ? (
				<p className="text-muted-foreground mb-4 text-sm">
					On hand {row.quantityOnHand} · reserved {row.quantityReserved} ·
					available {row.available}
				</p>
			) : null}

			<form
				id={formId}
				onSubmit={handleSubmit}
				className="space-y-4"
				noValidate
			>
				<div className="space-y-2">
					<Label htmlFor={deltaId} className="text-sm">
						Quantity change
					</Label>
					<Input
						id={deltaId}
						data-autofocus
						type="number"
						step={1}
						inputMode="numeric"
						value={delta}
						onChange={(event) => setDelta(event.target.value)}
						aria-invalid={Boolean(errors.quantityDelta)}
						aria-describedby={
							errors.quantityDelta ? `${deltaId}-error` : undefined
						}
						className="h-11"
						placeholder="e.g. -1 or 5"
					/>
					<p className="text-muted-foreground text-xs">
						Use a negative number to remove stock.
					</p>
					{errors.quantityDelta ? (
						<p id={`${deltaId}-error`} className="text-destructive text-xs">
							{errors.quantityDelta}
						</p>
					) : null}
					{nextOnHand !== null ? (
						<p className="text-xs">
							New on hand: <strong>{nextOnHand}</strong>
							{negative ? (
								<span className="text-destructive block">
									This would make stock negative; the API will reject it.
								</span>
							) : null}
							{!negative && belowReserved ? (
								<span className="text-destructive block">
									This would drop stock below the reserved quantity; the API
									will reject it.
								</span>
							) : null}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={reasonId} className="text-sm">
						Reason code
					</Label>
					<select
						id={reasonId}
						value={reasonCode}
						onChange={(event) => setReasonCode(event.target.value)}
						aria-invalid={Boolean(errors.reasonCode)}
						aria-describedby={
							errors.reasonCode ? `${reasonId}-error` : undefined
						}
						className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1"
					>
						<option value="">Select a reason…</option>
						{REASON_CODES.map((reason) => (
							<option key={reason.value} value={reason.value}>
								{reason.label}
							</option>
						))}
					</select>
					{errors.reasonCode ? (
						<p id={`${reasonId}-error`} className="text-destructive text-xs">
							{errors.reasonCode}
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
						placeholder="What happened to this stock?"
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
