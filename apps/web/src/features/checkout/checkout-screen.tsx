"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { Minus, Plus, Shirt } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { formatPoints } from "@/features/loyalty/format";
import {
	maxRedeemablePoints,
	parsePointsInput,
} from "@/features/loyalty/redemption";
import { useCart } from "./cart-context";
import { rememberCheckoutAttempt } from "./checkout-session";
import { getCheckoutErrorMessage, isUnauthorizedError } from "./errors";
import { formatMoneyMinor, formatVariant } from "./format";
import type { CartItem } from "./types";
import {
	useAccountProfile,
	useCheckoutBranches,
	useCreateCheckout,
	useLoyaltySummary,
	useRedemptionPreview,
} from "./use-checkout";

type FormErrors = {
	branch?: string;
	fullName?: string;
	phone?: string;
};

/** Numbered section heading for the checkout form, matching the bag's editorial style. */
function FormSectionHeading({
	index,
	id,
	children,
}: {
	index: string;
	id: string;
	children: string;
}) {
	return (
		<div className="flex items-baseline gap-3">
			<span
				aria-hidden="true"
				className="text-muted-foreground text-xs font-semibold tracking-widest"
			>
				{index}
			</span>
			<h2 id={id} className="text-sm font-bold tracking-wide uppercase">
				{children}
			</h2>
		</div>
	);
}

/** Small product photo in the summary; decorative because the name sits beside it. */
function SummaryThumb({ item }: { item: CartItem }) {
	if (item.imageUrl) {
		return (
			// biome-ignore lint/performance/noImgElement: catalogue images are served from the API/CDN, not the Next image pipeline.
			<img
				src={item.imageUrl}
				alt=""
				className="bg-muted aspect-3/4 w-12 shrink-0 object-cover"
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			className="bg-muted text-muted-foreground grid aspect-3/4 w-12 shrink-0 place-items-center"
		>
			<Shirt className="size-5" />
		</span>
	);
}

/**
 * Online checkout for a signed-in customer.
 *
 * The cart is only a convenience snapshot: the API re-prices every line and
 * holds stock inside a transaction, so client-side checks here are UX only.
 */
export function CheckoutScreen({ defaultName }: { defaultName?: string }) {
	const cart = useCart();
	const router = useRouter();
	const branches = useCheckoutBranches();
	const profile = useAccountProfile();
	const checkout = useCreateCheckout();

	const [fullName, setFullName] = useState<string>();
	const [phone, setPhone] = useState<string>();
	const [notes, setNotes] = useState("");
	const [formErrors, setFormErrors] = useState<FormErrors>({});
	const [loyaltyPointsText, setLoyaltyPointsText] = useState("");

	const loyalty = useLoyaltySummary();
	const loyaltyRule = loyalty.data?.rule ?? null;
	const loyaltyBalance = loyalty.data?.pointsBalance ?? 0;
	const showLoyalty = Boolean(loyaltyRule && loyaltyBalance > 0);

	const parsedLoyaltyPoints = parsePointsInput(loyaltyPointsText);
	const redemption = useRedemptionPreview(
		{
			saleTotalMinor: cart.subtotalMinor,
			points: parsedLoyaltyPoints ?? 0,
		},
		{ enabled: showLoyalty },
	);
	const maxPoints =
		redemption.data?.maxRedeemablePoints ??
		(loyaltyRule
			? maxRedeemablePoints({
					balance: loyaltyBalance,
					totalMinor: cart.subtotalMinor,
					rule: loyaltyRule,
				})
			: 0);
	const hasLoyaltyInput = loyaltyPointsText.trim() !== "";
	const loyaltyCheckPending =
		hasLoyaltyInput &&
		parsedLoyaltyPoints !== null &&
		parsedLoyaltyPoints > 0 &&
		redemption.isPending;
	const loyaltyError = !hasLoyaltyInput
		? null
		: parsedLoyaltyPoints === null
			? "Enter a whole number of points."
			: parsedLoyaltyPoints <= 0
				? "Enter at least one point to redeem."
				: redemption.isError
					? "We couldn’t check your points. Try again."
					: (redemption.data?.reason ?? null);
	const loyaltyBlocked = loyaltyCheckPending || Boolean(loyaltyError);
	const appliedPoints =
		hasLoyaltyInput &&
		parsedLoyaltyPoints !== null &&
		parsedLoyaltyPoints > 0 &&
		!loyaltyBlocked
			? parsedLoyaltyPoints
			: 0;
	const appliedValueMinor =
		appliedPoints > 0 ? (redemption.data?.valueMinor ?? 0) : 0;
	const payableMinor = Math.max(0, cart.subtotalMinor - appliedValueMinor);

	// A cart change that shrinks the redeemable maximum must not leave a stale
	// redemption behind; keep the typed value while it still fits.
	const previousSubtotal = useRef(cart.subtotalMinor);
	useEffect(() => {
		if (previousSubtotal.current === cart.subtotalMinor) {
			return;
		}
		previousSubtotal.current = cart.subtotalMinor;
		if (!loyaltyRule) {
			return;
		}
		const nextMax = maxRedeemablePoints({
			balance: loyaltyBalance,
			totalMinor: cart.subtotalMinor,
			rule: loyaltyRule,
		});
		setLoyaltyPointsText((current) => {
			const points = parsePointsInput(current);
			return points !== null && points > 0 && points > nextMax ? "" : current;
		});
	}, [cart.subtotalMinor, loyaltyBalance, loyaltyRule]);

	const selectedBranchId = branches.data?.[0]?.id ?? "";
	const nameValue =
		fullName ?? profile.data?.customerProfile?.fullName ?? defaultName ?? "";
	const phoneValue = phone ?? profile.data?.customerProfile?.phone ?? "";

	if (!cart.hydrated) {
		return (
			<div role="status" aria-busy="true">
				<span className="sr-only">Loading checkout</span>
				<div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
					<div className="space-y-6">
						<Skeleton className="h-7 w-40 rounded-none" />
						<div className="grid gap-4 sm:grid-cols-2">
							<Skeleton className="h-12 w-full rounded-none" />
							<Skeleton className="h-12 w-full rounded-none" />
						</div>
						<Skeleton className="h-28 w-full rounded-none" />
					</div>
					<Skeleton className="h-72 w-full rounded-none" />
				</div>
			</div>
		);
	}

	if (cart.items.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>Nothing to check out</EmptyTitle>
					<EmptyDescription>
						Your bag is empty. Add a piece from the catalogue first.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link href="/" className={buttonVariants({ className: "min-h-11" })}>
						Browse the shop
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const errors: FormErrors = {};
		const trimmedName = nameValue.trim();
		const trimmedPhone = phoneValue.trim();
		const phoneDigits = trimmedPhone.replace(/\D/g, "");

		if (!selectedBranchId) {
			errors.branch = "The boutique is not reachable right now. Try again.";
		}
		if (!trimmedName) {
			errors.fullName = "Enter your full name.";
		}
		if (phoneDigits.length < 7 || phoneDigits.length > 15) {
			errors.phone = "Enter a valid phone number.";
		}
		setFormErrors(errors);
		if (Object.keys(errors).length > 0) {
			return;
		}
		if (loyaltyBlocked) {
			return;
		}

		checkout.mutate(
			{
				branchId: selectedBranchId,
				items: cart.items.map(({ variantId, quantity }) => ({
					variantId,
					quantity,
				})),
				fullName: trimmedName,
				phone: trimmedPhone,
				notes: notes.trim() || undefined,
				loyaltyPoints: appliedPoints > 0 ? appliedPoints : undefined,
				callbackUrl:
					typeof window === "undefined"
						? undefined
						: `${window.location.origin}/checkout`,
			},
			{
				onSuccess: (result) => {
					cart.clearCart();
					rememberCheckoutAttempt(result.reference, result.authorizationUrl);
					if (result.authorizationUrl) {
						window.location.assign(result.authorizationUrl);
						return;
					}
					router.push(`/checkout/${result.reference}` as Route);
				},
			},
		);
	}

	return (
		<form onSubmit={handleSubmit} aria-label="Checkout" noValidate>
			<div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
				<div className="w-full max-w-2xl min-w-0 space-y-8">
					<section
						aria-labelledby="checkout-contact-heading"
						className="space-y-3"
					>
						<FormSectionHeading index="01" id="checkout-contact-heading">
							Contact details
						</FormSectionHeading>
						<p className="text-muted-foreground text-sm">
							We use these only to prepare your order for collection at the
							boutique.
						</p>

						<div className="grid gap-4 sm:grid-cols-2">
							<div className="space-y-2">
								<Label htmlFor="checkout-full-name">Full name</Label>
								<Input
									id="checkout-full-name"
									name="name"
									autoComplete="name"
									maxLength={200}
									value={nameValue}
									onChange={(event) => setFullName(event.target.value)}
									aria-invalid={Boolean(formErrors.fullName)}
									aria-describedby={
										formErrors.fullName ? "checkout-full-name-error" : undefined
									}
									className="h-12 rounded-none"
								/>
								{formErrors.fullName ? (
									<p
										id="checkout-full-name-error"
										className="text-destructive text-sm"
									>
										{formErrors.fullName}
									</p>
								) : null}
							</div>

							<div className="space-y-2">
								<Label htmlFor="checkout-phone">Phone</Label>
								<Input
									id="checkout-phone"
									name="phone"
									type="tel"
									inputMode="tel"
									autoComplete="tel"
									maxLength={30}
									value={phoneValue}
									onChange={(event) => setPhone(event.target.value)}
									aria-invalid={Boolean(formErrors.phone)}
									aria-describedby={
										formErrors.phone ? "checkout-phone-error" : undefined
									}
									className="h-12 rounded-none"
								/>
								{formErrors.phone ? (
									<p
										id="checkout-phone-error"
										className="text-destructive text-sm"
									>
										{formErrors.phone}
									</p>
								) : null}
							</div>
						</div>
					</section>

					{showLoyalty && loyaltyRule ? (
						<section
							aria-labelledby="checkout-loyalty-heading"
							className="space-y-3"
						>
							<FormSectionHeading index="02" id="checkout-loyalty-heading">
								Use loyalty points
							</FormSectionHeading>
							<div className="flex flex-wrap items-baseline justify-between gap-2">
								<Label htmlFor="checkout-loyalty-points">Points to use</Label>
								<span className="text-muted-foreground text-xs">
									Balance {formatPoints(loyaltyBalance)} points
								</span>
							</div>
							<div className="flex flex-wrap gap-2">
								<Input
									id="checkout-loyalty-points"
									inputMode="numeric"
									placeholder="0"
									value={loyaltyPointsText}
									onChange={(event) => setLoyaltyPointsText(event.target.value)}
									aria-invalid={Boolean(loyaltyError)}
									aria-describedby={
										loyaltyError ? "checkout-loyalty-error" : undefined
									}
									className="h-12 min-w-0 flex-1 rounded-none"
								/>
								<Button
									type="button"
									variant="outline"
									className="min-h-12 rounded-none"
									disabled={maxPoints <= 0}
									onClick={() => setLoyaltyPointsText(String(maxPoints))}
								>
									Use max
								</Button>
							</div>
							{parsedLoyaltyPoints !== null &&
							parsedLoyaltyPoints > 0 &&
							redemption.data ? (
								<p className="text-sm" aria-live="polite">
									{formatPoints(parsedLoyaltyPoints)} points ={" "}
									{formatMoneyMinor(redemption.data.valueMinor)} off
								</p>
							) : null}
							<p className="text-muted-foreground text-xs">
								Up to {formatPoints(maxPoints)} points · minimum{" "}
								{formatPoints(loyaltyRule.minRedeemPoints)} points
							</p>
							{loyaltyCheckPending ? (
								<p role="status" className="text-muted-foreground text-sm">
									Checking your points…
								</p>
							) : null}
							{loyaltyError ? (
								<p
									id="checkout-loyalty-error"
									role="alert"
									className="text-destructive text-sm"
								>
									{loyaltyError}
								</p>
							) : null}
						</section>
					) : null}

					<section
						aria-labelledby="checkout-notes-heading"
						className="space-y-3"
					>
						<FormSectionHeading
							index={showLoyalty ? "03" : "02"}
							id="checkout-notes-heading"
						>
							Notes (optional)
						</FormSectionHeading>
						<Label htmlFor="checkout-notes" className="sr-only">
							Order notes
						</Label>
						<Textarea
							id="checkout-notes"
							name="notes"
							maxLength={1000}
							value={notes}
							onChange={(event) => setNotes(event.target.value)}
							placeholder="Anything we should know before you collect?"
							className="rounded-none"
						/>
					</section>
				</div>

				<aside
					aria-labelledby="checkout-summary-heading"
					className="space-y-5 self-start lg:sticky lg:top-24"
				>
					<div className="flex items-baseline justify-between gap-4">
						<h2
							id="checkout-summary-heading"
							className="text-sm font-bold tracking-wide uppercase"
						>
							Order summary
						</h2>
						<Link
							href="/cart"
							className={buttonVariants({
								variant: "ghost",
								size: "sm",
								className: "text-muted-foreground min-h-11 hover:underline",
							})}
						>
							Edit bag
						</Link>
					</div>

					<ul className="max-h-80 scrollbar-thin space-y-4 overflow-y-auto overscroll-contain pr-2">
						{cart.items.map((item) => (
							<li key={item.variantId} className="flex gap-3 text-sm">
								<SummaryThumb item={item} />
								<div className="min-w-0 flex-1">
									<p className="leading-snug font-medium">{item.productName}</p>
									<p className="text-muted-foreground mt-0.5 text-xs">
										{formatVariant(item.size, item.colour)}
									</p>
									<div className="mt-1 flex items-center">
										<Button
											type="button"
											variant="ghost"
											size="icon"
											className="hover:bg-muted -ml-2 size-11 rounded-full"
											aria-label={`Decrease quantity of ${item.productName}`}
											disabled={item.quantity <= 1}
											onClick={() =>
												cart.updateQuantity(item.variantId, item.quantity - 1)
											}
										>
											<Minus aria-hidden="true" className="size-4" />
										</Button>
										<output
											aria-label={`Quantity of ${item.productName}`}
											className="min-w-6 text-center text-sm"
										>
											{item.quantity}
										</output>
										<Button
											type="button"
											variant="ghost"
											size="icon"
											className="hover:bg-muted size-11 rounded-full"
											aria-label={`Increase quantity of ${item.productName}`}
											onClick={() =>
												cart.updateQuantity(item.variantId, item.quantity + 1)
											}
										>
											<Plus aria-hidden="true" className="size-4" />
										</Button>
									</div>
								</div>
								<p className="shrink-0 font-medium">
									{formatMoneyMinor(item.unitPriceMinor * item.quantity)}
								</p>
							</li>
						))}
					</ul>

					<div className="space-y-2 border-t pt-4 text-sm">
						<div className="flex items-center justify-between">
							<span className="text-muted-foreground">Merchandise total</span>
							<span>{formatMoneyMinor(cart.subtotalMinor)}</span>
						</div>
						{appliedPoints > 0 ? (
							<div className="flex items-center justify-between">
								<span className="text-muted-foreground">
									Loyalty points ({formatPoints(appliedPoints)} pts)
								</span>
								<span>-{formatMoneyMinor(appliedValueMinor)}</span>
							</div>
						) : null}
						<div className="flex items-center justify-between">
							<span className="text-muted-foreground">Collection</span>
							<span className="text-muted-foreground">At the boutique</span>
						</div>
						<div className="flex items-center justify-between border-t pt-2">
							<span className="font-bold tracking-wide uppercase">
								Amount payable
							</span>
							<span className="text-base font-bold">
								{formatMoneyMinor(payableMinor)}
							</span>
						</div>
					</div>

					{checkout.error ? (
						<div
							role="alert"
							className="border-destructive/40 bg-destructive/5 space-y-2 border p-3 text-sm"
						>
							<p>{getCheckoutErrorMessage(checkout.error)}</p>
							{isUnauthorizedError(checkout.error) ? (
								<Link
									href="/login"
									className={buttonVariants({ variant: "outline", size: "sm" })}
								>
									Sign in
								</Link>
							) : null}
						</div>
					) : null}

					{formErrors.branch ? (
						<p role="alert" className="text-destructive text-sm">
							{formErrors.branch}
						</p>
					) : null}

					<div className="space-y-2">
						<Button
							type="submit"
							size="lg"
							className="min-h-12 w-full rounded-none tracking-wide uppercase"
							disabled={checkout.isPending}
						>
							{checkout.isPending ? "Placing order…" : "Place order"}
						</Button>
						<p className="text-muted-foreground text-xs">
							You will be redirected to the payment provider if online payment
							is configured. We never collect card details on this site.
						</p>
					</div>
				</aside>
			</div>
		</form>
	);
}
