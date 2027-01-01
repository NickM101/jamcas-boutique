"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@jamcas-boutique/ui/components/card";
import { Checkbox } from "@jamcas-boutique/ui/components/checkbox";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { formatSaleDateTime } from "@/features/checkout/format";
import { formatPoints } from "@/features/loyalty/format";
import { authClient } from "@/lib/auth-client";

import { useAccountOverview, useUpdateAccountProfile } from "./use-account";

const STAFF_TOOLS = [
	{ href: "/staff/inventory", label: "Inventory" },
	{ href: "/staff/transfers", label: "Transfers" },
	{ href: "/staff/reservations", label: "Reservations" },
	{ href: "/staff/sales", label: "Sales" },
] as const;

type Summary = {
	loyaltyPointsBalance: number;
	loyaltyPointsHeld: number;
	unreadNotificationCount: number;
	latestMeasurementAt: string | Date | null;
	upcomingReservation: {
		reference: string;
		startAt: string | Date;
	} | null;
	orderCount: number;
};

const EMPTY_SUMMARY: Summary = {
	loyaltyPointsBalance: 0,
	loyaltyPointsHeld: 0,
	unreadNotificationCount: 0,
	latestMeasurementAt: null,
	upcomingReservation: null,
	orderCount: 0,
};

function errorMessage(error: unknown): string {
	if (error instanceof Error && error.message.trim()) {
		return error.message;
	}
	if (
		typeof error === "object" &&
		error !== null &&
		"message" in error &&
		typeof (error as { message: unknown }).message === "string"
	) {
		return (error as { message: string }).message;
	}
	return "Something went wrong. Please try again.";
}

function digitsOf(phone: string): string {
	return phone.replace(/\D/g, "");
}

/**
 * Editable profile fields. The display name is Better Auth's `user.name`
 * (also the booking name on the customer profile); phone and notes live on
 * the customer profile and are saved through `account.updateProfile`, which
 * creates the profile on first use.
 */
function ProfileForm({
	userName,
	profileFullName,
	phone,
	notes,
}: {
	userName: string;
	profileFullName: string | null;
	phone: string | null;
	notes: string | null;
}) {
	const updateProfile = useUpdateAccountProfile();
	const [name, setName] = useState(profileFullName ?? userName);
	const [phoneValue, setPhoneValue] = useState(phone ?? "");
	const [notesValue, setNotesValue] = useState(notes ?? "");
	const [errors, setErrors] = useState<{
		name?: string;
		phone?: string;
		notes?: string;
		form?: string;
	}>({});
	const [status, setStatus] = useState<string | null>(null);
	const [savingName, setSavingName] = useState(false);

	const saving = updateProfile.isPending || savingName;

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmedName = name.trim();
		const trimmedPhone = phoneValue.trim();
		const trimmedNotes = notesValue.trim();
		const nextErrors: typeof errors = {};

		if (trimmedName.length < 2) {
			nextErrors.name = "Name must be at least 2 characters.";
		}
		if (trimmedPhone) {
			const digits = digitsOf(trimmedPhone);
			if (digits.length < 7 || digits.length > 15) {
				nextErrors.phone = "Enter a valid phone number.";
			}
		}
		if (trimmedNotes.length > 1000) {
			nextErrors.notes = "Notes must be 1000 characters or fewer.";
		}
		setErrors(nextErrors);
		setStatus(null);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		const payload: {
			fullName?: string;
			phone?: string | null;
			notes?: string | null;
		} = {};
		if (trimmedName !== (profileFullName ?? "")) {
			payload.fullName = trimmedName;
		}
		if (trimmedPhone !== (phone ?? "")) {
			payload.phone = trimmedPhone || null;
		}
		if (trimmedNotes !== (notes ?? "")) {
			payload.notes = trimmedNotes || null;
		}

		try {
			if (Object.keys(payload).length > 0) {
				await updateProfile.mutateAsync(payload);
			}
			if (trimmedName !== userName) {
				setSavingName(true);
				const { error } = await authClient.updateUser({
					name: trimmedName,
				});
				if (error) {
					setErrors({
						form: `Your phone and notes were saved, but the name could not be updated: ${errorMessage(error)}`,
					});
					return;
				}
			}
			setStatus("Your details are saved.");
		} catch (error) {
			setErrors({ form: errorMessage(error) });
		} finally {
			setSavingName(false);
		}
	}

	return (
		<form onSubmit={handleSubmit} aria-label="Your details" noValidate>
			<div className="grid gap-4">
				<div className="space-y-1">
					<Label htmlFor="account-name">Full name</Label>
					<Input
						id="account-name"
						name="name"
						autoComplete="name"
						value={name}
						onChange={(event) => setName(event.target.value)}
						aria-invalid={Boolean(errors.name)}
						aria-describedby={errors.name ? "account-name-error" : undefined}
						className="h-11"
					/>
					{errors.name ? (
						<p id="account-name-error" className="text-destructive text-sm">
							{errors.name}
						</p>
					) : null}
				</div>
				<div className="space-y-1">
					<Label htmlFor="account-phone">
						Phone <span className="text-muted-foreground">(optional)</span>
					</Label>
					<Input
						id="account-phone"
						name="phone"
						type="tel"
						autoComplete="tel"
						inputMode="tel"
						placeholder="e.g. +254700000000"
						value={phoneValue}
						onChange={(event) => setPhoneValue(event.target.value)}
						aria-invalid={Boolean(errors.phone)}
						aria-describedby={errors.phone ? "account-phone-error" : undefined}
						className="h-11"
					/>
					{errors.phone ? (
						<p id="account-phone-error" className="text-destructive text-sm">
							{errors.phone}
						</p>
					) : (
						<p className="text-muted-foreground text-xs">
							Used for fitting and order updates. Leave blank to remove it.
						</p>
					)}
				</div>
			</div>
			<div className="mt-4 space-y-1">
				<Label htmlFor="account-notes">
					Notes <span className="text-muted-foreground">(optional)</span>
				</Label>
				<Textarea
					id="account-notes"
					name="notes"
					maxLength={1000}
					value={notesValue}
					onChange={(event) => setNotesValue(event.target.value)}
					placeholder="Sizes, styles or fitting preferences the boutique should know."
					aria-invalid={Boolean(errors.notes)}
					aria-describedby={errors.notes ? "account-notes-error" : undefined}
				/>
				{errors.notes ? (
					<p id="account-notes-error" className="text-destructive text-sm">
						{errors.notes}
					</p>
				) : null}
			</div>

			{errors.form ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 mt-4 border p-3 text-sm"
				>
					{errors.form}
				</p>
			) : null}
			{status ? (
				<p
					role="status"
					className="mt-4 border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
				>
					{status}
				</p>
			) : null}

			<Button
				type="submit"
				size="lg"
				className="mt-4 min-h-11"
				disabled={saving}
			>
				{saving ? "Saving…" : "Save details"}
			</Button>
		</form>
	);
}

/** Change the sign-in email through Better Auth. */
function EmailForm({
	currentEmail,
	onChanged,
}: {
	currentEmail: string;
	onChanged: () => void;
}) {
	const [newEmail, setNewEmail] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [status, setStatus] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmed = newEmail.trim().toLowerCase();
		setStatus(null);
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
			setError("Enter a valid email address.");
			return;
		}
		if (trimmed === currentEmail.toLowerCase()) {
			setError("Enter a different email address.");
			return;
		}
		setError(null);
		setSubmitting(true);
		try {
			const { error: authError } = await authClient.changeEmail({
				newEmail: trimmed,
				callbackURL: "/account",
			});
			if (authError) {
				setError(errorMessage(authError));
				return;
			}
			setNewEmail("");
			setStatus("Email updated. Use the new address next time you sign in.");
			onChanged();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<form
			onSubmit={handleSubmit}
			aria-label="Change email"
			noValidate
			className="space-y-3"
		>
			<div className="space-y-1">
				<Label htmlFor="account-new-email">New email</Label>
				<Input
					id="account-new-email"
					name="newEmail"
					type="email"
					autoComplete="email"
					inputMode="email"
					value={newEmail}
					onChange={(event) => setNewEmail(event.target.value)}
					aria-invalid={Boolean(error)}
					placeholder={currentEmail}
					className="h-11"
				/>
				<p className="text-muted-foreground text-xs">
					Current: {currentEmail}. You will sign in with the new address
					afterwards.
				</p>
			</div>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			{status ? (
				<p
					role="status"
					className="border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
				>
					{status}
				</p>
			) : null}
			<Button
				type="submit"
				size="lg"
				variant="outline"
				className="min-h-11"
				disabled={submitting}
			>
				{submitting ? "Changing…" : "Change email"}
			</Button>
		</form>
	);
}

/** Change the password; other sessions are revoked by default. */
function PasswordForm() {
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [status, setStatus] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setStatus(null);
		if (!currentPassword) {
			setError("Enter your current password.");
			return;
		}
		if (newPassword.length < 8) {
			setError("New password must be at least 8 characters.");
			return;
		}
		if (newPassword !== confirmPassword) {
			setError("New passwords do not match.");
			return;
		}
		setError(null);
		setSubmitting(true);
		try {
			const { error: authError } = await authClient.changePassword({
				currentPassword,
				newPassword,
				revokeOtherSessions,
			});
			if (authError) {
				setError(errorMessage(authError));
				return;
			}
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
			setStatus("Password changed.");
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<form
			onSubmit={handleSubmit}
			aria-label="Change password"
			noValidate
			className="space-y-3"
		>
			<div className="grid gap-3 sm:grid-cols-2">
				<div className="space-y-1">
					<Label htmlFor="account-current-password">Current password</Label>
					<Input
						id="account-current-password"
						name="currentPassword"
						type="password"
						autoComplete="current-password"
						value={currentPassword}
						onChange={(event) => setCurrentPassword(event.target.value)}
						className="h-11"
					/>
				</div>
				<div className="space-y-1">
					<Label htmlFor="account-new-password">New password</Label>
					<Input
						id="account-new-password"
						name="newPassword"
						type="password"
						autoComplete="new-password"
						value={newPassword}
						onChange={(event) => setNewPassword(event.target.value)}
						className="h-11"
					/>
				</div>
				<div className="space-y-1">
					<Label htmlFor="account-confirm-password">Confirm new password</Label>
					<Input
						id="account-confirm-password"
						name="confirmPassword"
						type="password"
						autoComplete="new-password"
						value={confirmPassword}
						onChange={(event) => setConfirmPassword(event.target.value)}
						className="h-11"
					/>
				</div>
			</div>
			<div className="flex items-start gap-3">
				<Checkbox
					id="account-revoke-sessions"
					checked={revokeOtherSessions}
					onCheckedChange={(checked) =>
						setRevokeOtherSessions(checked === true)
					}
				/>
				<Label htmlFor="account-revoke-sessions" className="font-normal">
					Sign out my other devices
				</Label>
			</div>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			{status ? (
				<p
					role="status"
					className="border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
				>
					{status}
				</p>
			) : null}
			<Button
				type="submit"
				size="lg"
				variant="outline"
				className="min-h-11"
				disabled={submitting}
			>
				{submitting ? "Changing…" : "Change password"}
			</Button>
		</form>
	);
}

function SummaryCards({ summary }: { summary: Summary }) {
	const availablePoints =
		summary.loyaltyPointsBalance - summary.loyaltyPointsHeld;
	const cards: {
		label: string;
		value: string;
		detail?: string;
		href: Route;
	}[] = [
		{
			label: "Loyalty points",
			value: `${formatPoints(availablePoints)} available`,
			detail:
				summary.loyaltyPointsHeld > 0
					? `${formatPoints(summary.loyaltyPointsHeld)} held for a pending checkout`
					: undefined,
			href: "/account/loyalty",
		},
		{
			label: "Notifications",
			value:
				summary.unreadNotificationCount === 0
					? "All caught up"
					: `${summary.unreadNotificationCount} unread`,
			href: "/account/notifications",
		},
		{
			label: "Measurements",
			value: summary.latestMeasurementAt
				? formatSaleDateTime(summary.latestMeasurementAt)
				: "No measurements yet",
			href: "/account/measurements",
		},
		{
			label: "Next fitting",
			value: summary.upcomingReservation
				? formatSaleDateTime(summary.upcomingReservation.startAt)
				: "No upcoming fitting",
			href: "/account/reservations",
		},
		{
			label: "Purchases",
			value: `${summary.orderCount} ${summary.orderCount === 1 ? "purchase" : "purchases"}`,
			href: "/account/orders",
		},
	];

	return (
		<Card className="min-w-0">
			<CardHeader>
				<CardTitle>At a glance</CardTitle>
			</CardHeader>
			<CardContent>
				<ul className="grid gap-3 sm:grid-cols-2">
					{cards.map((card) => (
						<li key={card.label}>
							<Link
								href={card.href}
								className="border-border hover:border-primary block border p-4 transition-colors"
							>
								<span className="text-muted-foreground block text-xs tracking-wide uppercase">
									{card.label}
								</span>
								<span className="mt-1 block text-sm font-medium">
									{card.value}
								</span>
								{card.detail ? (
									<span className="text-muted-foreground mt-1 block text-xs">
										{card.detail}
									</span>
								) : null}
							</Link>
						</li>
					))}
				</ul>
			</CardContent>
		</Card>
	);
}

/**
 * The signed-in user's account home: editable profile details, email and
 * password changes, an at-a-glance summary, member details and any staff
 * roles with shortcuts to the staff workspace.
 */
export function AccountDetails() {
	const account = useAccountOverview();

	if (account.isPending) {
		return (
			<div role="status" aria-busy="true">
				<span className="sr-only">Loading your account details</span>
				<Skeleton className="h-44 w-full" />
			</div>
		);
	}

	if (account.isError) {
		return (
			<div role="alert" className="space-y-2 text-sm">
				<p className="text-destructive">{account.error.message}</p>
				<button
					type="button"
					onClick={() => account.refetch()}
					className={buttonVariants({ variant: "outline", size: "sm" })}
				>
					Try again
				</button>
			</div>
		);
	}

	const { user, roles, customerProfile } = account.data;
	const summary: Summary = account.data.summary ?? EMPTY_SUMMARY;
	const memberSince = user.createdAt ?? customerProfile?.createdAt ?? null;

	// Two columns on large screens with equal-height rows: summary/member
	// details, then details/email (below member details), then password
	// and staff tools full width. Cards stretch to their row height.
	return (
		<div className="grid gap-4 lg:grid-cols-2">
			<SummaryCards summary={summary} />

			<Card className="min-w-0">
				<CardHeader>
					<CardTitle>Member details</CardTitle>
				</CardHeader>
				<CardContent>
					<dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
						<div className="space-y-1">
							<dt className="text-muted-foreground">Member since</dt>
							<dd>{memberSince ? formatSaleDateTime(memberSince) : "—"}</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-muted-foreground">Email</dt>
							<dd>
								{user.email}
								<span className="text-muted-foreground">
									{" · "}
									{user.emailVerified ? "Verified" : "Not verified"}
								</span>
							</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-muted-foreground">Account</dt>
							<dd>
								{roles.length === 0 ? (
									<span className="text-muted-foreground">
										Customer account
									</span>
								) : (
									<span className="flex flex-wrap gap-1">
										{[...new Set(roles.map((role) => role.role))].map(
											(role) => (
												<span
													key={role}
													className="border-border border px-2 py-1 text-xs"
												>
													{role}
												</span>
											),
										)}
									</span>
								)}
							</dd>
						</div>
						<div className="space-y-1">
							<dt className="text-muted-foreground">Personalisation</dt>
							<dd>
								{customerProfile?.engagementOptOut ? "Off" : "On"}
								<span className="text-muted-foreground">
									{" · "}
									<Link
										href="/account/measurements"
										className="underline underline-offset-4"
									>
										Manage in measurements
									</Link>
								</span>
							</dd>
						</div>
					</dl>
				</CardContent>
			</Card>

			<Card className="min-w-0">
				<CardHeader>
					<CardTitle>Your details</CardTitle>
				</CardHeader>
				<CardContent>
					<ProfileForm
						userName={user.name}
						profileFullName={customerProfile?.fullName ?? null}
						phone={customerProfile?.phone ?? null}
						notes={customerProfile?.notes ?? null}
					/>
				</CardContent>
			</Card>

			<Card className="min-w-0">
				<CardHeader>
					<CardTitle>Email</CardTitle>
				</CardHeader>
				<CardContent>
					<EmailForm
						currentEmail={user.email}
						onChanged={() => {
							void account.refetch();
						}}
					/>
				</CardContent>
			</Card>

			<Card className="min-w-0 lg:col-span-2">
				<CardHeader>
					<CardTitle>Password</CardTitle>
				</CardHeader>
				<CardContent>
					<PasswordForm />
				</CardContent>
			</Card>

			{roles.length > 0 && (
				<Card className="min-w-0 lg:col-span-2">
					<CardHeader>
						<CardTitle>Staff tools</CardTitle>
					</CardHeader>
					<CardContent className="grid gap-2 text-sm sm:grid-cols-2">
						{STAFF_TOOLS.map((item) => (
							<Link
								key={item.href}
								href={item.href}
								className={buttonVariants({ variant: "outline" })}
							>
								{item.label}
							</Link>
						))}
					</CardContent>
				</Card>
			)}
		</div>
	);
}
