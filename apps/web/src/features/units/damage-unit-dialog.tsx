"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { getErrorMessage } from "@/app/staff/_lib/errors";

type DamageUnitDialogProps = {
	open: boolean;
	/** The unit being written off, with enough identity to confirm it. */
	unit: { serial: string; sku?: string } | null;
	onClose: () => void;
	onSubmit: (reason: string) => void;
	isPending: boolean;
	error: unknown;
};

/**
 * Write off one in-stock unit. The reason is mandatory and is stored on the
 * stock movement and the audit log, so a damaged garment is always traceable.
 */
export function DamageUnitDialog({
	open,
	unit,
	onClose,
	onSubmit,
	isPending,
	error,
}: DamageUnitDialogProps) {
	const formId = useId();
	const reasonId = useId();
	const [reason, setReason] = useState("");
	const [reasonError, setReasonError] = useState<string | null>(null);

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmed = reason.trim();
		if (trimmed === "") {
			setReasonError("Enter a reason for marking this unit damaged.");
			return;
		}
		if (trimmed.length > 300) {
			setReasonError("Reason must be 300 characters or fewer.");
			return;
		}
		setReasonError(null);
		onSubmit(trimmed);
	}

	return (
		<Dialog
			open={open}
			title="Mark unit damaged?"
			description={
				unit
					? `${unit.serial}${unit.sku ? ` · ${unit.sku}` : ""} leaves the sellable stock for good.`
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
						Keep unit
					</Button>
					<Button
						type="submit"
						form={formId}
						variant="destructive"
						className="min-h-11"
						disabled={isPending}
					>
						{isPending ? "Marking…" : "Mark damaged"}
					</Button>
				</>
			}
		>
			<form
				id={formId}
				onSubmit={handleSubmit}
				className="space-y-3"
				noValidate
			>
				<div className="space-y-2">
					<Label htmlFor={reasonId} className="text-sm">
						Reason
					</Label>
					<Textarea
						id={reasonId}
						data-autofocus
						value={reason}
						onChange={(event) => {
							setReason(event.target.value);
							setReasonError(null);
						}}
						maxLength={300}
						aria-invalid={Boolean(reasonError)}
						className="min-h-20"
						placeholder="e.g. Torn seam found during fitting"
					/>
					{reasonError ? (
						<p className="text-destructive text-xs">{reasonError}</p>
					) : (
						<p className="text-muted-foreground text-xs">
							Stored on the stock movement and the audit log.
						</p>
					)}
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
