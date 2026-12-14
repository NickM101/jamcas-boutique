"use client";

import { Button } from "@jamcas-boutique/ui/components/button";

import { Dialog } from "@/app/staff/_components/dialog";
import { getErrorMessage } from "@/app/staff/_lib/errors";

type ConfirmDialogProps = {
	open: boolean;
	title: string;
	description?: string;
	note?: string;
	confirmLabel: string;
	cancelLabel?: string;
	destructive?: boolean;
	isPending?: boolean;
	error?: unknown;
	onCancel: () => void;
	onConfirm: () => void;
};

/**
 * Explicit confirmation for deactivations and removals. The API never
 * hard-deletes catalogue rows that products may reference (A-002/A-003).
 */
export function ConfirmDialog({
	open,
	title,
	description,
	note = "Nothing is deleted: history, stock and sales keep referencing this record.",
	confirmLabel,
	cancelLabel = "Cancel",
	destructive = false,
	isPending = false,
	error,
	onCancel,
	onConfirm,
}: ConfirmDialogProps) {
	return (
		<Dialog
			open={open}
			title={title}
			description={description}
			onClose={onCancel}
			closeDisabled={isPending}
			footer={
				<>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onCancel}
						disabled={isPending}
					>
						{cancelLabel}
					</Button>
					<Button
						type="button"
						variant={destructive ? "destructive" : "default"}
						className="min-h-11"
						onClick={onConfirm}
						disabled={isPending}
					>
						{isPending ? "Working…" : confirmLabel}
					</Button>
				</>
			}
		>
			<p className="text-muted-foreground text-sm">{note}</p>
			{error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive mt-3 border p-3 text-sm"
				>
					{getErrorMessage(error)}
				</p>
			) : null}
		</Dialog>
	);
}
