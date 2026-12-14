"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";
import { formatKes, parseKesToMinor } from "@/lib/money";

import { SaleStatusBadge } from "./sale-status-badge";
import {
	isSaleOpen,
	isSaleSettled,
	PAYMENT_METHOD_LABELS,
	POS_PAYMENT_METHODS,
} from "./status";
import type { PosPaymentMethod, SaleDetail } from "./types";

type ReceiptPanelProps = {
	sale: SaleDetail;
	onClose: () => void;
	onRecordPayment: (values: {
		method: PosPaymentMethod;
		amountMinor: number;
	}) => void;
	onCancelSale: (reason: string) => void;
	paymentPending: boolean;
	paymentError: unknown;
	cancelPending: boolean;
	cancelError: unknown;
	notice: string | null;
};

export function ReceiptPanel({
	sale,
	onClose,
	onRecordPayment,
	onCancelSale,
	paymentPending,
	paymentError,
	cancelPending,
	cancelError,
	notice,
}: ReceiptPanelProps) {
	const id = useId();
	const [method, setMethod] = useState<PosPaymentMethod>("CASH");
	const [amount, setAmount] = useState("");
	const [cancelReason, setCancelReason] = useState("");
	const [showCancel, setShowCancel] = useState(false);

	const open = isSaleOpen(sale.status);
	const settled = isSaleSettled(sale.status);
	const amountMinor = parseKesToMinor(amount);
	const amountError =
		amount.trim() === ""
			? "Enter the amount received."
			: amountMinor === null || amountMinor <= 0
				? "Enter a valid KES amount."
				: amountMinor > sale.balanceDueMinor
					? `The balance is ${formatKes(sale.balanceDueMinor)}.`
					: null;

	function submitPayment(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!amountMinor || amountError || paymentPending) {
			return;
		}
		onRecordPayment({ method, amountMinor });
	}

	function submitCancel(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (cancelPending) {
			return;
		}
		onCancelSale(cancelReason.trim());
		setCancelReason("");
		setShowCancel(false);
	}

	return (
		<section
			className="space-y-4 border p-4"
			aria-labelledby={`${id}-heading`}
			aria-live="polite"
		>
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div>
					<h2 id={`${id}-heading`} className="text-lg font-semibold">
						Receipt {sale.reference}
					</h2>
					<p className="text-muted-foreground text-xs">
						{sale.branch.name} · {formatDateTime(sale.createdAt)}
					</p>
				</div>
				<SaleStatusBadge status={sale.status} />
			</div>

			{settled ? (
				<p
					role="status"
					className="border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
				>
					Sale complete. Payment of {formatKes(sale.amountPaidMinor)} recorded.
				</p>
			) : open ? (
				<p className="border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
					Part payment recorded. Balance due{" "}
					<strong>{formatKes(sale.balanceDueMinor)}</strong>.
				</p>
			) : (
				<p className="border p-3 text-sm">
					This sale is {sale.status.toLowerCase().replaceAll("_", " ")}.
				</p>
			)}

			{notice ? (
				<p role="status" className="bg-muted/50 border p-3 text-sm">
					{notice}
				</p>
			) : null}

			<div className="space-y-2">
				<h3 className="text-base font-semibold">Items</h3>
				<ul className="space-y-2">
					{sale.items.map((item) => (
						<li
							key={item.id}
							className="flex flex-wrap items-baseline justify-between gap-2 border p-2 text-sm"
						>
							<span>
								{item.productNameSnapshot} · {item.skuSnapshot} ·{" "}
								{formatVariant(item.sizeSnapshot, item.colourSnapshot)}
							</span>
							<span className="tabular-nums">
								{item.quantity} × {formatKes(item.unitPriceMinor)} ={" "}
								{formatKes(item.lineTotalMinor)}
							</span>
							{item.units && item.units.length > 0 ? (
								<span className="text-muted-foreground w-full text-xs">
									Units:{" "}
									{item.units
										.map(
											(unit) =>
												`${unit.serial}${unit.releasedAt ? " (returned)" : ""}`,
										)
										.join(", ")}
								</span>
							) : null}
						</li>
					))}
				</ul>
			</div>

			<dl className="space-y-1 text-sm">
				<div className="flex justify-between gap-4">
					<dt className="text-muted-foreground">Subtotal</dt>
					<dd className="tabular-nums">{formatKes(sale.subtotalMinor)}</dd>
				</div>
				{sale.discountMinor > 0 ? (
					<div className="flex justify-between gap-4">
						<dt className="text-muted-foreground">
							Discount{sale.discountReason ? ` (${sale.discountReason})` : ""}
						</dt>
						<dd className="tabular-nums">-{formatKes(sale.discountMinor)}</dd>
					</div>
				) : null}
				<div className="flex justify-between gap-4 font-semibold">
					<dt>Total</dt>
					<dd className="tabular-nums">{formatKes(sale.totalMinor)}</dd>
				</div>
				<div className="flex justify-between gap-4">
					<dt className="text-muted-foreground">Paid</dt>
					<dd className="tabular-nums">{formatKes(sale.amountPaidMinor)}</dd>
				</div>
				<div className="flex justify-between gap-4">
					<dt className="text-muted-foreground">Balance</dt>
					<dd className="tabular-nums">{formatKes(sale.balanceDueMinor)}</dd>
				</div>
			</dl>

			{sale.payments.length > 0 ? (
				<div className="space-y-1">
					<h3 className="text-base font-semibold">Payments</h3>
					<ul className="space-y-1 text-sm">
						{sale.payments.map((payment) => (
							<li key={payment.id} className="flex justify-between gap-2">
								<span>
									{PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
									{payment.status.toLowerCase()}
								</span>
								<span className="tabular-nums">
									{formatKes(payment.amountMinor)}
								</span>
							</li>
						))}
					</ul>
				</div>
			) : null}

			{open ? (
				<div className="space-y-4">
					<form
						onSubmit={submitPayment}
						className="space-y-2 border p-3"
						aria-label="Record payment"
						noValidate
					>
						<h3 className="text-base font-semibold">Record payment</h3>
						<div className="grid gap-2 sm:grid-cols-2">
							<div className="space-y-1">
								<Label htmlFor={`${id}-method`} className="text-xs">
									Method
								</Label>
								<select
									id={`${id}-method`}
									value={method}
									onChange={(event) =>
										setMethod(event.target.value as PosPaymentMethod)
									}
									className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1"
								>
									{POS_PAYMENT_METHODS.map((value) => (
										<option key={value} value={value}>
											{PAYMENT_METHOD_LABELS[value]}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1">
								<Label htmlFor={`${id}-amount`} className="text-xs">
									Amount (KES)
								</Label>
								<Input
									id={`${id}-amount`}
									inputMode="decimal"
									value={amount}
									onChange={(event) => setAmount(event.target.value)}
									placeholder="0"
									aria-label="Payment amount to record"
									className="h-11"
								/>
							</div>
						</div>
						{amount.trim() !== "" && amountError ? (
							<p className="text-destructive text-xs">{amountError}</p>
						) : null}
						{paymentError ? (
							<p role="alert" className="text-destructive text-sm">
								{getErrorMessage(paymentError)}
							</p>
						) : null}
						<Button
							type="submit"
							className="min-h-11"
							disabled={paymentPending || Boolean(amountError)}
						>
							{paymentPending ? "Recording…" : "Record payment"}
						</Button>
					</form>

					<div className="space-y-2">
						{showCancel ? (
							<form
								onSubmit={submitCancel}
								className="space-y-2 border p-3"
								aria-label="Cancel sale"
								noValidate
							>
								<h3 className="text-base font-semibold">Cancel sale</h3>
								<p className="text-muted-foreground text-sm">
									The stock is returned to the branch. Recorded payments are
									kept for the audit trail; refunds are handled outside this
									screen.
								</p>
								<Label htmlFor={`${id}-cancel-reason`} className="text-xs">
									Reason (optional)
								</Label>
								<Textarea
									id={`${id}-cancel-reason`}
									value={cancelReason}
									onChange={(event) => setCancelReason(event.target.value)}
									maxLength={500}
									className="min-h-20"
								/>
								{cancelError ? (
									<p role="alert" className="text-destructive text-sm">
										{getErrorMessage(cancelError)}
									</p>
								) : null}
								<div className="flex flex-wrap gap-2">
									<Button
										type="submit"
										variant="destructive"
										className="min-h-11"
										disabled={cancelPending}
									>
										{cancelPending ? "Cancelling…" : "Confirm cancellation"}
									</Button>
									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={() => setShowCancel(false)}
										disabled={cancelPending}
									>
										Keep sale
									</Button>
								</div>
							</form>
						) : (
							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={() => setShowCancel(true)}
							>
								Cancel sale
							</Button>
						)}
					</div>
				</div>
			) : null}

			<Button
				type="button"
				variant="outline"
				className="min-h-11"
				onClick={onClose}
			>
				Close receipt
			</Button>
		</section>
	);
}
