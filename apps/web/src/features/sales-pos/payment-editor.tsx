"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useId } from "react";

import { formatKes, parseKesToMinor } from "@/lib/money";

import { PAYMENT_METHOD_LABELS, POS_PAYMENT_METHODS } from "./status";
import type { PaymentDraft, PosPaymentMethod } from "./types";

type PaymentEditorProps = {
	payments: PaymentDraft[];
	totalMinor: number;
	onAdd: () => void;
	onRemove: (key: string) => void;
	onChange: (key: string, patch: Partial<PaymentDraft>) => void;
	onExactAmount: () => void;
	disabled?: boolean;
};

export function PaymentEditor({
	payments,
	totalMinor,
	onAdd,
	onRemove,
	onChange,
	onExactAmount,
	disabled = false,
}: PaymentEditorProps) {
	const id = useId();
	const parsed = payments.map((payment) => parseKesToMinor(payment.amount));
	const paidMinor = parsed.reduce<number>(
		(sum, amount) => sum + (amount !== null && amount > 0 ? amount : 0),
		0,
	);
	const balanceMinor = totalMinor - paidMinor;
	const overpaid = paidMinor > totalMinor;

	return (
		<section className="space-y-3" aria-labelledby={`${id}-heading`}>
			<div>
				<h2 id={`${id}-heading`} className="text-lg font-semibold">
					Payments
				</h2>
				<p className="text-muted-foreground text-sm">
					Split cash and M-Pesa across rows. Leave a row empty to record a
					deposit and settle the balance later.
				</p>
			</div>

			<ul className="space-y-3">
				{payments.map((payment, index) => {
					const amountMinor = parsed[index];
					const invalid =
						payment.amount.trim() !== "" &&
						(amountMinor === null || amountMinor <= 0);

					return (
						<li
							key={payment.key}
							className="grid gap-2 border p-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end"
						>
							<div className="space-y-1">
								<Label
									htmlFor={`${id}-method-${payment.key}`}
									className="text-xs"
								>
									Method
								</Label>
								<select
									id={`${id}-method-${payment.key}`}
									value={payment.method}
									onChange={(event) =>
										onChange(payment.key, {
											method: event.target.value as PosPaymentMethod,
										})
									}
									disabled={disabled}
									className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1 disabled:opacity-50"
								>
									{POS_PAYMENT_METHODS.map((method) => (
										<option key={method} value={method}>
											{PAYMENT_METHOD_LABELS[method]}
										</option>
									))}
								</select>
							</div>

							<div className="space-y-1">
								<Label
									htmlFor={`${id}-amount-${payment.key}`}
									className="text-xs"
								>
									Amount (KES)
								</Label>
								<Input
									id={`${id}-amount-${payment.key}`}
									inputMode="decimal"
									value={payment.amount}
									onChange={(event) =>
										onChange(payment.key, { amount: event.target.value })
									}
									disabled={disabled}
									placeholder="0"
									aria-invalid={invalid}
									aria-label={`Payment amount ${index + 1}`}
									className="h-11"
								/>
								{invalid ? (
									<p className="text-destructive text-xs">
										Enter a valid KES amount.
									</p>
								) : null}
							</div>

							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={() => onRemove(payment.key)}
								disabled={disabled || payments.length === 1}
								aria-label={`Remove payment ${index + 1}`}
							>
								Remove
							</Button>
						</li>
					);
				})}
			</ul>

			<div className="flex flex-wrap gap-2">
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onAdd}
					disabled={disabled || payments.length >= 10}
				>
					Add payment
				</Button>
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onExactAmount}
					disabled={disabled || balanceMinor <= 0}
				>
					Exact amount
				</Button>
			</div>

			<dl className="space-y-1 border p-3 text-sm">
				<div className="flex justify-between gap-4">
					<dt className="text-muted-foreground">Total</dt>
					<dd className="tabular-nums">{formatKes(totalMinor)}</dd>
				</div>
				<div className="flex justify-between gap-4">
					<dt className="text-muted-foreground">Paid</dt>
					<dd className="tabular-nums" data-testid="payments-paid">
						{formatKes(paidMinor)}
					</dd>
				</div>
				<div className="flex justify-between gap-4 border-t pt-1 font-semibold">
					<dt>Balance</dt>
					<dd className="tabular-nums" data-testid="payments-balance">
						{formatKes(balanceMinor)}
					</dd>
				</div>
			</dl>

			{overpaid ? (
				<p role="alert" className="text-destructive text-sm">
					Payments exceed the sale total by {formatKes(paidMinor - totalMinor)}.
					Reduce a payment before completing the sale.
				</p>
			) : null}
		</section>
	);
}
