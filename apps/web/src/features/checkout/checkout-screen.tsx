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
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useCart } from "./cart-context";
import { rememberCheckoutAttempt } from "./checkout-session";
import { getCheckoutErrorMessage, isUnauthorizedError } from "./errors";
import { formatMoneyMinor, formatVariant } from "./format";
import {
	useAccountProfile,
	useCheckoutBranches,
	useCreateCheckout,
} from "./use-checkout";

type FormErrors = {
	branch?: string;
	fullName?: string;
	phone?: string;
};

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

	const [branchId, setBranchId] = useState<string>();
	const [fullName, setFullName] = useState<string>();
	const [phone, setPhone] = useState<string>();
	const [notes, setNotes] = useState("");
	const [formErrors, setFormErrors] = useState<FormErrors>({});

	const selectedBranchId = branchId ?? branches.data?.[0]?.id ?? "";
	const nameValue =
		fullName ?? profile.data?.customerProfile?.fullName ?? defaultName ?? "";
	const phoneValue = phone ?? profile.data?.customerProfile?.phone ?? "";

	if (!cart.hydrated) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading checkout</span>
				<Skeleton className="h-40 w-full" />
				<Skeleton className="h-40 w-full" />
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
			errors.branch = "Choose a branch for collection.";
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
		<form
			onSubmit={handleSubmit}
			aria-label="Checkout"
			className="space-y-6"
			noValidate
		>
			<section aria-labelledby="checkout-branch-heading" className="space-y-3">
				<h2 id="checkout-branch-heading" className="text-base font-semibold">
					Collection branch
				</h2>
				{branches.isPending ? (
					<Skeleton className="h-11 w-full" />
				) : branches.isError ? (
					<div
						role="alert"
						className="border-destructive/40 bg-destructive/5 space-y-2 border p-3 text-sm"
					>
						<p>We couldn’t load the branches.</p>
						<p className="text-muted-foreground">{branches.error.message}</p>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							onClick={() => branches.refetch()}
						>
							Try again
						</Button>
					</div>
				) : (
					<>
						<Label htmlFor="checkout-branch">Branch</Label>
						<select
							id="checkout-branch"
							value={selectedBranchId}
							onChange={(event) => setBranchId(event.target.value)}
							aria-invalid={Boolean(formErrors.branch)}
							aria-describedby={
								formErrors.branch ? "checkout-branch-error" : undefined
							}
							className="border-input bg-background focus-visible:ring-ring h-11 w-full border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
						>
							<option value="">Choose a branch</option>
							{branches.data?.map((branch) => (
								<option key={branch.id} value={branch.id}>
									{branch.name}
								</option>
							))}
						</select>
						{formErrors.branch ? (
							<p
								id="checkout-branch-error"
								className="text-destructive text-sm"
							>
								{formErrors.branch}
							</p>
						) : null}
					</>
				)}
			</section>

			<section aria-labelledby="checkout-contact-heading" className="space-y-3">
				<h2 id="checkout-contact-heading" className="text-base font-semibold">
					Contact details
				</h2>
				<p className="text-muted-foreground text-xs">
					We use these only to prepare your order for collection.
				</p>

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
						className="h-11"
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
						className="h-11"
					/>
					{formErrors.phone ? (
						<p id="checkout-phone-error" className="text-destructive text-sm">
							{formErrors.phone}
						</p>
					) : null}
				</div>
			</section>

			<section aria-labelledby="checkout-summary-heading" className="space-y-3">
				<h2 id="checkout-summary-heading" className="text-base font-semibold">
					Order summary
				</h2>
				<ul className="space-y-2">
					{cart.items.map((item) => (
						<li
							key={item.variantId}
							className="flex flex-wrap items-start justify-between gap-2 text-sm"
						>
							<div>
								<p className="font-medium">{item.productName}</p>
								<p className="text-muted-foreground text-xs">
									{formatVariant(item.size, item.colour)} · Qty {item.quantity}
								</p>
							</div>
							<p>{formatMoneyMinor(item.unitPriceMinor * item.quantity)}</p>
						</li>
					))}
				</ul>
				<div className="flex items-center justify-between border-t pt-2 text-sm">
					<span className="text-muted-foreground">Subtotal</span>
					<span className="text-base font-semibold">
						{formatMoneyMinor(cart.subtotalMinor)}
					</span>
				</div>
				<Link
					href="/cart"
					className={buttonVariants({ variant: "ghost", size: "sm" })}
				>
					Edit bag
				</Link>
			</section>

			<section aria-labelledby="checkout-notes-heading" className="space-y-2">
				<h2 id="checkout-notes-heading" className="text-base font-semibold">
					Notes{" "}
					<span className="text-muted-foreground font-normal">(optional)</span>
				</h2>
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
				/>
			</section>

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

			<div className="space-y-2">
				<Button
					type="submit"
					size="lg"
					className="min-h-11 w-full"
					disabled={checkout.isPending}
				>
					{checkout.isPending ? "Placing order…" : "Place order"}
				</Button>
				<p className="text-muted-foreground text-xs">
					You will be redirected to the payment provider if online payment is
					configured. We never collect card details on this site.
				</p>
			</div>
		</form>
	);
}
