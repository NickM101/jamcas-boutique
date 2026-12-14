"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { BadgeCheck, History, ReceiptText } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage, isForbidden } from "@/app/staff/_lib/errors";
import { BranchSelector } from "@/features/inventory/branch-selector";
import type { LoyaltyCustomer } from "@/features/loyalty/types";
import { formatKes, minorToKesInput, parseKesToMinor } from "@/lib/money";

import {
	addLine,
	cartSubtotalMinor,
	cartTotalMinor,
	linesToInput,
	removeLine,
	setLineQuantity,
} from "./cart";
import { newIdempotencyKey } from "./idempotency";
import {
	maxRedeemablePoints,
	parsePointsInput,
	redemptionValueMinor,
	validateRedemption,
} from "./loyalty";
import { LoyaltyCustomerSection } from "./loyalty-customer";
import { PaymentEditor } from "./payment-editor";
import { ReceiptPanel } from "./receipt-panel";
import { RecentSales } from "./recent-sales";
import { SaleCart } from "./sale-cart";
import { SaleDetailDialog } from "./sale-detail-dialog";
import { SALE_STATUS_LABELS, SALE_STATUSES } from "./status";
import type {
	CartLine,
	PaymentDraft,
	PosPaymentMethod,
	SaleDetail,
	SaleStatus,
} from "./types";
import {
	useAddPosPayment,
	useBranchCatalogue,
	useBranches,
	useCancelSale,
	useCreatePosSale,
	useLoyaltyLookup,
	useLoyaltyRules,
	usePosProducts,
	usePosSales,
	useReservationPrefill,
} from "./use-sales";
import { type PickedVariant, VariantPicker } from "./variant-picker";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

function blankPayment(key: string): PaymentDraft {
	return { key, method: "CASH", amount: "" };
}

type SalesScreenProps = {
	/** Reservation query parameter; preloads the held items for conversion. */
	reservationId?: string | null;
};

export function SalesScreen({ reservationId = null }: SalesScreenProps) {
	const branches = useBranches();
	const [branchId, setBranchId] = useState<string | null>(null);
	const selectedBranchId = branchId ?? branches.data?.[0]?.id ?? null;

	const [search, setSearch] = useState("");
	const products = usePosProducts(selectedBranchId, search);

	const [lines, setLines] = useState<CartLine[]>([]);
	const [discount, setDiscount] = useState("");
	const [discountReason, setDiscountReason] = useState("");
	const [notes, setNotes] = useState("");
	const paymentSequence = useRef(2);
	const [payments, setPayments] = useState<PaymentDraft[]>([
		blankPayment("payment-1"),
	]);
	const [idempotencyKey, setIdempotencyKey] = useState(() =>
		newIdempotencyKey(),
	);

	const [customer, setCustomer] = useState<LoyaltyCustomer | null>(null);
	const [customerPhone, setCustomerPhone] = useState("");
	const [lookupPhone, setLookupPhone] = useState("");
	const [loyaltyPointsInput, setLoyaltyPointsInput] = useState("");
	const loyaltyLookup = useLoyaltyLookup(lookupPhone);
	const loyaltyRules = useLoyaltyRules();
	const loyaltyRule = loyaltyRules.data ?? null;

	const [receipt, setReceipt] = useState<SaleDetail | null>(null);
	const [receiptNotice, setReceiptNotice] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const [recentStatus, setRecentStatus] = useState<SaleStatus | "ALL">("ALL");
	const recentSales = usePosSales(selectedBranchId, recentStatus);
	const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);

	const createSale = useCreatePosSale();
	const addPayment = useAddPosPayment();
	const cancelSale = useCancelSale();

	const reservation = useReservationPrefill(reservationId);
	const prefillCatalogue = useBranchCatalogue(
		selectedBranchId,
		Boolean(reservationId),
	);
	const [reservationToConvert, setReservationToConvert] = useState<
		string | null
	>(null);
	// A ref (not state) so StrictMode's double effect cannot prefill twice.
	const appliedReservationId = useRef<string | null>(null);

	// A reservation belongs to one branch; select it before resolving prices.
	useEffect(() => {
		const reservationBranchId = reservation.data?.branch.id;
		if (reservationBranchId && branchId === null) {
			setBranchId(reservationBranchId);
		}
	}, [reservation.data, branchId]);

	// Prefill held items once the reservation and branch catalogue are known.
	useEffect(() => {
		if (!reservationId || appliedReservationId.current === reservationId) {
			return;
		}
		const detail = reservation.data;
		const catalogue = prefillCatalogue.data;
		if (!detail || !catalogue) {
			return;
		}
		appliedReservationId.current = reservationId;

		if (detail.status !== "CONFIRMED" && detail.status !== "READY") {
			setNotice(
				`Reservation ${detail.reference} is ${detail.status.toLowerCase()} and cannot be converted.`,
			);
			return;
		}

		setLines((current) => {
			let next = current;
			for (const item of detail.items) {
				if (item.status !== "ALLOCATED") {
					continue;
				}
				const product = catalogue.find((candidate) =>
					candidate.variants.some((variant) => variant.id === item.variantId),
				);
				const variant = product?.variants.find(
					(candidate) => candidate.id === item.variantId,
				);
				if (!product || !variant) {
					continue;
				}
				next = addLine(
					next,
					{
						variantId: variant.id,
						sku: variant.sku,
						productName: product.name,
						size: variant.size,
						colour: variant.colour,
						unitPriceMinor:
							variant.priceOverrideMinor ?? product.basePriceMinor,
						available: variant.availability?.available ?? 0,
						heldQuantity: item.quantity,
					},
					item.quantity,
				);
			}
			return next;
		});
		setReservationToConvert(detail.id);
		setNotice(`Reservation ${detail.reference} items added to the sale.`);
	}, [reservationId, reservation.data, prefillCatalogue.data]);

	const subtotalMinor = cartSubtotalMinor(lines);
	const discountText = discount.trim();
	const parsedDiscount =
		discountText === "" ? 0 : parseKesToMinor(discountText);
	const discountError =
		discountText !== "" && parsedDiscount === null
			? "Enter a valid KES discount."
			: parsedDiscount !== null && parsedDiscount > subtotalMinor
				? "The discount cannot exceed the subtotal."
				: parsedDiscount !== null &&
						parsedDiscount > 0 &&
						discountReason.trim() === ""
					? "A reason is required for a discount."
					: null;
	const effectiveDiscount = parsedDiscount ?? 0;
	const totalMinor = cartTotalMinor(lines, effectiveDiscount);

	const paymentAmounts = payments.map((payment) => ({
		...payment,
		amountMinor: parseKesToMinor(payment.amount),
	}));
	const paidMinor = paymentAmounts.reduce(
		(sum, payment) =>
			sum +
			(payment.amount.trim() !== "" &&
			payment.amountMinor !== null &&
			payment.amountMinor > 0
				? payment.amountMinor
				: 0),
		0,
	);
	const invalidPayment = paymentAmounts.some(
		(payment) =>
			payment.amount.trim() !== "" &&
			(payment.amountMinor === null || payment.amountMinor <= 0),
	);
	const overpaid = paidMinor > totalMinor;
	const parsedLoyaltyPoints = parsePointsInput(loyaltyPointsInput);
	const loyaltyValueMinor =
		loyaltyRule && parsedLoyaltyPoints !== null
			? redemptionValueMinor(parsedLoyaltyPoints, loyaltyRule)
			: 0;
	const maxPoints =
		customer && loyaltyRule
			? maxRedeemablePoints({
					balance: customer.pointsBalance,
					totalMinor,
					rule: loyaltyRule,
				})
			: 0;
	const remainingDueMinor = Math.max(0, totalMinor - paidMinor);
	const loyaltyError =
		customer && !loyaltyRules.isPending
			? loyaltyRules.error
				? parsedLoyaltyPoints !== null && parsedLoyaltyPoints > 0
					? "Loyalty rules could not be loaded. Retry before redeeming points."
					: null
				: validateRedemption({
						pointsText: loyaltyPointsInput,
						points: parsedLoyaltyPoints,
						balance: customer.pointsBalance,
						totalMinor,
						remainingDueMinor,
						rule: loyaltyRule,
					})
			: null;
	const blockingError = discountError
		? discountError
		: invalidPayment
			? "Enter a valid amount for every payment, or clear the row."
			: null;
	const canComplete =
		Boolean(selectedBranchId) &&
		lines.length > 0 &&
		!blockingError &&
		!loyaltyError &&
		!overpaid &&
		!createSale.isPending;

	function resetDraft() {
		setLines([]);
		setDiscount("");
		setDiscountReason("");
		setNotes("");
		setPayments([blankPayment(`payment-${paymentSequence.current++}`)]);
		setIdempotencyKey(newIdempotencyKey());
		setReservationToConvert(null);
		setCustomer(null);
		setCustomerPhone("");
		setLookupPhone("");
		setLoyaltyPointsInput("");
	}

	function handleBranchChange(nextBranchId: string) {
		setBranchId(nextBranchId);
		setReceipt(null);
		setReceiptNotice(null);
		setNotice(null);
		createSale.reset();
		addPayment.reset();
		cancelSale.reset();
		resetDraft();
	}

	function handleAddVariant(variant: PickedVariant, quantity: number) {
		setLines((current) => addLine(current, variant, quantity));
	}

	function handleQuantityChange(variantId: string, quantity: number) {
		setLines((current) => setLineQuantity(current, variantId, quantity));
	}

	function handleRemove(variantId: string) {
		setLines((current) => removeLine(current, variantId));
	}

	function handleFindCustomer() {
		const phone = customerPhone.trim();
		if (!phone) {
			return;
		}
		if (phone === lookupPhone) {
			void loyaltyLookup.refetch();
			return;
		}
		setLookupPhone(phone);
	}

	function handleAttachCustomer(selected: LoyaltyCustomer) {
		setCustomer(selected);
		setCustomerPhone("");
		setLookupPhone("");
		setLoyaltyPointsInput("");
	}

	function handleRemoveCustomer() {
		setCustomer(null);
		setLoyaltyPointsInput("");
	}

	function updatePayment(key: string, patch: Partial<PaymentDraft>) {
		setPayments((current) =>
			current.map((payment) =>
				payment.key === key ? { ...payment, ...patch } : payment,
			),
		);
	}

	function handleExactAmount() {
		const balance = totalMinor - paidMinor;
		if (balance <= 0) {
			return;
		}
		const value = minorToKesInput(balance);
		setPayments((current) => {
			const emptyIndex = current.findIndex(
				(payment) => payment.amount.trim() === "",
			);
			if (emptyIndex >= 0) {
				return current.map((payment, index) =>
					index === emptyIndex ? { ...payment, amount: value } : payment,
				);
			}
			return [
				...current,
				{
					key: `payment-${paymentSequence.current++}`,
					method: "CASH",
					amount: value,
				},
			];
		});
	}

	function handleComplete() {
		if (!canComplete || !selectedBranchId) {
			return;
		}

		createSale.mutate(
			{
				branchId: selectedBranchId,
				idempotencyKey,
				items: linesToInput(lines),
				payments: paymentAmounts
					.filter(
						(payment) =>
							payment.amount.trim() !== "" &&
							payment.amountMinor !== null &&
							payment.amountMinor > 0,
					)
					.map((payment) => ({
						method: payment.method,
						amountMinor: payment.amountMinor as number,
					})),
				reservationId: reservationToConvert ?? undefined,
				customerProfileId: customer?.customerProfileId,
				loyaltyPoints:
					customer && parsedLoyaltyPoints !== null && parsedLoyaltyPoints > 0
						? parsedLoyaltyPoints
						: undefined,
				discountMinor: effectiveDiscount > 0 ? effectiveDiscount : undefined,
				discountReason:
					effectiveDiscount > 0 ? discountReason.trim() : undefined,
				notes: notes.trim() === "" ? undefined : notes.trim(),
			},
			{
				onSuccess: (sale) => {
					addPayment.reset();
					cancelSale.reset();
					setReceipt(sale);
					setReceiptNotice(null);
					setNotice(`Sale ${sale.reference} created.`);
					resetDraft();
				},
			},
		);
	}

	function handleRecordPayment(values: {
		method: PosPaymentMethod;
		amountMinor: number;
	}) {
		if (!receipt) {
			return;
		}
		addPayment.mutate(
			{
				saleId: receipt.id,
				method: values.method,
				amountMinor: values.amountMinor,
				// A fresh key per attempt keeps a deliberate retry from double-paying.
				idempotencyKey: newIdempotencyKey(),
			},
			{
				onSuccess: (sale) => {
					setReceipt(sale);
					setReceiptNotice("Payment recorded.");
				},
			},
		);
	}

	function handleCancelSale(reason: string) {
		if (!receipt) {
			return;
		}
		const reference = receipt.reference;
		cancelSale.mutate(
			{ saleId: receipt.id, reason: reason === "" ? undefined : reason },
			{
				onSuccess: () => {
					setReceipt(null);
					setReceiptNotice(null);
					setNotice(`Sale ${reference} cancelled.`);
				},
			},
		);
	}

	const forbidden = recentSales.error ? isForbidden(recentSales.error) : false;

	return (
		<div className="space-y-6">
			<div>
				<h1 className="flex items-center gap-2.5 text-2xl font-semibold">
					<ReceiptText
						aria-hidden="true"
						className="text-primary size-8 shrink-0"
					/>
					Point of sale
				</h1>
				<p className="text-muted-foreground text-[15px]">
					Create an in-store sale, split the payment across cash and M-Pesa, and
					convert a fitting reservation when the customer takes the garments.
				</p>
			</div>

			{branches.isPending ? (
				<Skeleton className="h-11 w-full max-w-sm" />
			) : branches.error ? (
				<StaffErrorState
					error={branches.error}
					title="Could not load branches"
					onRetry={() => branches.refetch()}
				/>
			) : branches.data.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No active branches are configured.
				</p>
			) : (
				<BranchSelector
					branches={branches.data}
					value={selectedBranchId}
					onChange={handleBranchChange}
					disabled={recentSales.isFetching || createSale.isPending}
				/>
			)}

			{reservationId ? (
				<section
					aria-label="Reservation conversion"
					className="space-y-1 border p-3 text-sm"
				>
					{reservation.isPending ? (
						<Skeleton className="h-6 w-64" />
					) : reservation.error ? (
						<p className="text-destructive">
							{getErrorMessage(reservation.error)}
						</p>
					) : reservation.data ? (
						<>
							<p className="font-medium">
								Reservation {reservation.data.reference}
							</p>
							<p className="text-muted-foreground text-xs">
								{reservation.data.customerProfile.fullName ??
									reservation.data.customerProfile.phone ??
									"Unnamed customer"}{" "}
								· {reservation.data.branch.name} · {reservation.data.status}
							</p>
							{reservationToConvert ? (
								<p className="text-xs">
									Held items are in the cart. Completing the sale consumes the
									reservation.
								</p>
							) : null}
						</>
					) : null}
				</section>
			) : null}

			{notice ? (
				<p role="status" className="bg-muted/50 border p-3 text-sm">
					{notice}
				</p>
			) : null}

			{forbidden ? (
				<StaffErrorState error={recentSales.error} title="Not authorized" />
			) : (
				<>
					{receipt ? (
						<ReceiptPanel
							// A new receipt revision resets the local payment/cancel forms.
							key={`${receipt.id}-${receipt.status}-${receipt.amountPaidMinor}`}
							sale={receipt}
							onClose={() => {
								setReceipt(null);
								setReceiptNotice(null);
							}}
							onRecordPayment={handleRecordPayment}
							onCancelSale={handleCancelSale}
							paymentPending={addPayment.isPending}
							paymentError={addPayment.error}
							cancelPending={cancelSale.isPending}
							cancelError={cancelSale.error}
							notice={receiptNotice}
						/>
					) : null}

					<div className="grid gap-6 lg:grid-cols-2">
						<div className="space-y-6">
							<VariantPicker
								products={products.data ?? []}
								search={search}
								onSearchChange={setSearch}
								isPending={products.isPending}
								error={products.error}
								onRetry={() => products.refetch()}
								cartLines={lines}
								onAdd={handleAddVariant}
							/>

							<SaleCart
								lines={lines}
								discount={discount}
								discountReason={discountReason}
								notes={notes}
								discountMinor={parsedDiscount}
								discountError={discountError}
								onQuantityChange={handleQuantityChange}
								onRemove={handleRemove}
								onDiscountChange={setDiscount}
								onDiscountReasonChange={setDiscountReason}
								onNotesChange={setNotes}
							/>

							<LoyaltyCustomerSection
								attached={customer}
								phone={customerPhone}
								onPhoneChange={setCustomerPhone}
								onFind={handleFindCustomer}
								lookupHasRun={lookupPhone !== ""}
								lookupPending={loyaltyLookup.isFetching}
								lookupError={loyaltyLookup.error}
								lookupResults={loyaltyLookup.data ?? []}
								onAttach={handleAttachCustomer}
								onRemove={handleRemoveCustomer}
								rule={loyaltyRule}
								rulePending={loyaltyRules.isPending}
								ruleError={loyaltyRules.error}
								points={loyaltyPointsInput}
								onPointsChange={setLoyaltyPointsInput}
								pointsValueMinor={loyaltyValueMinor}
								maxRedeemablePoints={maxPoints}
								pointsError={loyaltyError}
							/>

							<PaymentEditor
								payments={payments}
								totalMinor={totalMinor}
								onAdd={() =>
									setPayments((current) => [
										...current,
										blankPayment(`payment-${paymentSequence.current++}`),
									])
								}
								onRemove={(key) =>
									setPayments((current) =>
										current.length === 1
											? current
											: current.filter((payment) => payment.key !== key),
									)
								}
								onChange={updatePayment}
								onExactAmount={handleExactAmount}
								disabled={createSale.isPending}
							/>

							<div className="space-y-2">
								{blockingError ? (
									<p
										role="alert"
										className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
									>
										{blockingError}
									</p>
								) : null}

								{createSale.error ? (
									<div
										role="alert"
										className="border-destructive/40 bg-destructive/5 space-y-1 border p-3 text-sm"
									>
										<p className="text-destructive">
											{getErrorMessage(createSale.error)}
										</p>
										{isForbidden(createSale.error) ? (
											<p className="text-muted-foreground text-xs">
												Your account may not have the sales role at this branch,
												or the discount exceeds the branch limit and needs a
												manager or owner.
											</p>
										) : null}
									</div>
								) : null}

								{lines.length === 0 ? (
									<p className="text-muted-foreground text-[15px]">
										Add an item above to complete this sale.
									</p>
								) : null}
								<Button
									type="button"
									className="min-h-13 w-full gap-2 text-base sm:w-auto"
									onClick={handleComplete}
									disabled={!canComplete}
								>
									<BadgeCheck aria-hidden="true" />
									{createSale.isPending
										? "Creating…"
										: `Complete sale · ${formatKes(totalMinor)}`}
								</Button>
							</div>
						</div>

						<section
							className="space-y-3"
							aria-labelledby="recent-sales-heading"
						>
							<div className="flex flex-wrap items-end justify-between gap-2">
								<h2
									id="recent-sales-heading"
									className="flex items-center gap-2 text-lg font-semibold"
								>
									<History
										aria-hidden="true"
										className="text-primary size-6 shrink-0"
									/>
									Recent sales
								</h2>
								<div className="w-full max-w-[12rem] space-y-1">
									<Label htmlFor="recent-sale-status" className="text-xs">
										Status filter
									</Label>
									<select
										id="recent-sale-status"
										value={recentStatus}
										onChange={(event) =>
											setRecentStatus(event.target.value as SaleStatus | "ALL")
										}
										className={SELECT_CLASS}
									>
										<option value="ALL">All statuses</option>
										{SALE_STATUSES.map((status) => (
											<option key={status} value={status}>
												{SALE_STATUS_LABELS[status]}
											</option>
										))}
									</select>
								</div>
							</div>

							{recentSales.isPending ? (
								<div className="space-y-2">
									<Skeleton className="h-28 w-full" />
									<Skeleton className="h-28 w-full" />
								</div>
							) : recentSales.error ? (
								<StaffErrorState
									error={recentSales.error}
									title={forbidden ? undefined : "Could not load recent sales"}
									onRetry={forbidden ? undefined : () => recentSales.refetch()}
								/>
							) : (
								<RecentSales
									sales={recentSales.data ?? []}
									onSelect={(sale) => setSelectedSaleId(sale.id)}
								/>
							)}
						</section>
					</div>

					<SaleDetailDialog
						key={selectedSaleId ?? "closed"}
						saleId={selectedSaleId}
						onClose={() => setSelectedSaleId(null)}
					/>
				</>
			)}
		</div>
	);
}
