"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Checkbox } from "@jamcas-boutique/ui/components/checkbox";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import Link from "next/link";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";

import { getReturnErrorMessage } from "./errors";
import { formatReturnMoney, formatReturnVariant } from "./format";
import { RETURN_CONDITION_LABELS } from "./status";
import type {
	ReturnItemCondition,
	ReturnLineDraft,
	SaleForReturn,
} from "./types";
import { useRequestReturn, useSaleReturnedQuantities } from "./use-returns";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

type LineErrors = Record<string, string>;

function initialDrafts(
	sale: SaleForReturn,
	returned: ReadonlyMap<string, number>,
): Record<string, ReturnLineDraft> {
	const drafts: Record<string, ReturnLineDraft> = {};
	for (const line of sale.items) {
		const remaining = line.quantity - (returned.get(line.id) ?? 0);
		drafts[line.id] = {
			selected: false,
			quantity: remaining > 0 ? "1" : "0",
			condition: "SELLABLE",
			restock: true,
		};
	}
	return drafts;
}

type RequestReturnDialogProps = {
	sale: SaleForReturn;
	onClose: () => void;
};

/**
 * Request a return for one completed sale. The API locks the sale and checks
 * the remaining quantities, the 14-day window and the refund, so this form
 * only collects what the customer wants back.
 */
export function RequestReturnDialog({
	sale,
	onClose,
}: RequestReturnDialogProps) {
	const requestReturn = useRequestReturn();
	const { returnedBySaleItemId, isPending: returnedQuantitiesPending } =
		useSaleReturnedQuantities(sale.id);
	const [drafts, setDrafts] = useState<Record<string, ReturnLineDraft>>(() =>
		initialDrafts(sale, returnedBySaleItemId),
	);
	const [reason, setReason] = useState("");
	const [itemsError, setItemsError] = useState<string | null>(null);
	const [lineErrors, setLineErrors] = useState<LineErrors>({});
	const [reasonError, setReasonError] = useState<string | null>(null);

	const reasonId = useId();

	function remainingFor(lineId: string, soldQuantity: number): number {
		return Math.max(0, soldQuantity - (returnedBySaleItemId.get(lineId) ?? 0));
	}

	function updateDraft(lineId: string, patch: Partial<ReturnLineDraft>) {
		setDrafts((current) => ({
			...current,
			[lineId]: { ...current[lineId], ...patch },
		}));
	}

	function handleCondition(lineId: string, condition: ReturnItemCondition) {
		// Damaged garments never go back on the shelf.
		updateDraft(lineId, {
			condition,
			restock: condition !== "DAMAGED",
		});
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const selectedLines = sale.items.filter(
			(line) => drafts[line.id]?.selected,
		);
		const nextLineErrors: LineErrors = {};
		const items: Array<{
			saleItemId: string;
			quantity: number;
			condition: ReturnItemCondition;
			restock: boolean;
		}> = [];

		for (const line of selectedLines) {
			const draft = drafts[line.id];
			const remaining = remainingFor(line.id, line.quantity);
			const quantity = Number.parseInt(draft.quantity, 10);
			if (!Number.isInteger(quantity) || quantity < 1 || quantity > remaining) {
				nextLineErrors[line.id] =
					remaining > 0
						? `Enter a quantity between 1 and ${remaining}.`
						: "This item has no returnable quantity left.";
				continue;
			}
			items.push({
				saleItemId: line.id,
				quantity,
				condition: draft.condition,
				restock: draft.condition === "DAMAGED" ? false : draft.restock,
			});
		}

		const nextItemsError =
			selectedLines.length === 0 ? "Choose at least one item to return." : null;
		const nextReasonError = reason.trim()
			? null
			: "Enter a reason for the return.";

		setItemsError(nextItemsError);
		setLineErrors(nextLineErrors);
		setReasonError(nextReasonError);

		if (
			nextItemsError ||
			nextReasonError ||
			Object.keys(nextLineErrors).length > 0
		) {
			return;
		}

		requestReturn.mutate({
			saleId: sale.id,
			items,
			reason: reason.trim(),
		});
	}

	const created = requestReturn.data;
	const selectableLines = sale.items.filter(
		(line) => remainingFor(line.id, line.quantity) > 0,
	);

	return (
		<Dialog
			open
			title="Return or exchange"
			description={`Sale ${sale.reference}`}
			onClose={onClose}
			closeDisabled={requestReturn.isPending}
			footer={
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onClose}
					disabled={requestReturn.isPending}
				>
					Close
				</Button>
			}
		>
			{created ? (
				<div className="space-y-3">
					<p role="status" className="bg-muted/50 border p-3 text-sm">
						Return {created.reference} requested. The boutique will review it
						and contact you about the refund.
					</p>
					<Link
						href="/account/returns"
						className={buttonVariants({ className: "min-h-11" })}
					>
						View my returns
					</Link>
				</div>
			) : (
				<form onSubmit={handleSubmit} className="space-y-5" noValidate>
					<fieldset className="space-y-3">
						<legend className="text-base font-semibold">Items to return</legend>
						<p className="text-muted-foreground text-xs">
							Returns are accepted within 14 days of a completed sale. Refunds
							go back to the original payment.
						</p>

						{sale.items.map((line) => {
							const remaining = remainingFor(line.id, line.quantity);
							const draft = drafts[line.id];
							const lineError = lineErrors[line.id];
							const checkboxId = `return-line-${line.id}`;
							return (
								<div key={line.id} className="space-y-2 border p-3">
									<div className="flex items-start gap-3">
										<Checkbox
											id={checkboxId}
											checked={draft.selected}
											disabled={remaining === 0}
											onCheckedChange={(checked) =>
												updateDraft(line.id, { selected: checked === true })
											}
										/>
										<div className="space-y-1">
											<Label htmlFor={checkboxId} className="text-sm">
												Return {line.productNameSnapshot} · {line.skuSnapshot}
											</Label>
											<p className="text-muted-foreground text-xs">
												{formatReturnVariant(
													line.sizeSnapshot,
													line.colourSnapshot,
												)}{" "}
												· Purchased {line.quantity} ·{" "}
												{formatReturnMoney(line.lineTotalMinor)}
											</p>
											<p className="text-xs">
												{remaining === 0
													? "Already returned."
													: `${remaining} available to return.`}
											</p>
											{line.units && line.units.length > 0 ? (
												<div className="text-xs">
													<p className="text-muted-foreground">Sold units</p>
													<ul
														aria-label={`Sold units for ${line.skuSnapshot}`}
														className="space-y-0.5"
													>
														{line.units.map((unit) => (
															<li key={unit.id} className="font-mono">
																{unit.serial} ·{" "}
																{unit.releasedAt
																	? "already returned"
																	: unit.status.toLowerCase()}
															</li>
														))}
													</ul>
													<p className="text-muted-foreground">
														The exact unit is confirmed when staff receive the
														return.
													</p>
												</div>
											) : null}
										</div>
									</div>

									{draft.selected ? (
										<div className="grid gap-3 pl-7 sm:grid-cols-3">
											<div className="space-y-1">
												<Label
													htmlFor={`${checkboxId}-quantity`}
													className="text-xs"
												>
													Quantity for {line.skuSnapshot}
												</Label>
												<Input
													id={`${checkboxId}-quantity`}
													type="number"
													inputMode="numeric"
													min={1}
													max={remaining}
													value={draft.quantity}
													onChange={(event) =>
														updateDraft(line.id, {
															quantity: event.target.value,
														})
													}
													aria-invalid={Boolean(lineError)}
													className="h-11"
												/>
											</div>

											<div className="space-y-1">
												<Label
													htmlFor={`${checkboxId}-condition`}
													className="text-xs"
												>
													Condition for {line.skuSnapshot}
												</Label>
												<select
													id={`${checkboxId}-condition`}
													value={draft.condition}
													onChange={(event) =>
														handleCondition(
															line.id,
															event.target.value as ReturnItemCondition,
														)
													}
													className={SELECT_CLASS}
												>
													{(
														Object.keys(
															RETURN_CONDITION_LABELS,
														) as ReturnItemCondition[]
													).map((condition) => (
														<option key={condition} value={condition}>
															{RETURN_CONDITION_LABELS[condition]}
														</option>
													))}
												</select>
											</div>

											<div className="flex items-end pb-1">
												<div className="flex items-center gap-2">
													<Checkbox
														id={`${checkboxId}-restock`}
														checked={draft.restock}
														disabled={draft.condition === "DAMAGED"}
														onCheckedChange={(checked) =>
															updateDraft(line.id, {
																restock: checked === true,
															})
														}
													/>
													<Label
														htmlFor={`${checkboxId}-restock`}
														className="text-xs"
													>
														Restock {line.skuSnapshot}
													</Label>
												</div>
											</div>
										</div>
									) : null}

									{lineError ? (
										<p className="text-destructive text-xs">{lineError}</p>
									) : null}
								</div>
							);
						})}

						{selectableLines.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								Every item on this sale has already been returned.
							</p>
						) : null}
						{itemsError ? (
							<p role="alert" className="text-destructive text-xs">
								{itemsError}
							</p>
						) : null}
					</fieldset>

					<div className="space-y-1">
						<Label htmlFor={reasonId} className="text-sm">
							Reason for return
						</Label>
						<Textarea
							id={reasonId}
							value={reason}
							onChange={(event) => setReason(event.target.value)}
							maxLength={500}
							aria-invalid={Boolean(reasonError)}
							aria-describedby={reasonError ? `${reasonId}-error` : undefined}
							placeholder="Why are you returning these items?"
							className="min-h-20"
						/>
						{reasonError ? (
							<p id={`${reasonId}-error`} className="text-destructive text-xs">
								{reasonError}
							</p>
						) : null}
					</div>

					{requestReturn.error ? (
						<p
							role="alert"
							className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
						>
							{getReturnErrorMessage(requestReturn.error)}
						</p>
					) : null}

					<Button
						type="submit"
						className="min-h-11 w-full sm:w-auto"
						disabled={
							requestReturn.isPending ||
							returnedQuantitiesPending ||
							selectableLines.length === 0
						}
					>
						{requestReturn.isPending ? "Requesting…" : "Request return"}
					</Button>
				</form>
			)}
		</Dialog>
	);
}
