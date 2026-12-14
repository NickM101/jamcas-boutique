"use client";

import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import Link from "next/link";

import { authClient } from "@/lib/auth-client";

import { BookingForm } from "./booking-form";
import type { BookableVariant } from "./types";

type ReserveSectionProps = {
	branchId: string;
	branchName: string;
	variant: BookableVariant;
};

/**
 * Customer booking entry point on the product page.
 *
 * Sign-in is required (R-005). The login flow currently always lands on
 * /dashboard, so there is no product return path to preserve yet; the
 * signed-out CTA simply links to /login.
 */
export function ReserveSection({
	branchId,
	branchName,
	variant,
}: ReserveSectionProps) {
	const { data: session, isPending } = authClient.useSession();

	if (isPending) {
		return <Skeleton className="h-44 w-full" />;
	}

	if (!session) {
		return (
			<div className="space-y-2">
				<Link
					href="/login"
					className={buttonVariants({
						size: "lg",
						className: "min-h-11 w-full",
					})}
				>
					Sign in to reserve
				</Link>
				<p className="text-muted-foreground text-xs">
					Sign in to book a free fitting at {branchName}.
				</p>
			</div>
		);
	}

	return (
		<BookingForm
			branchId={branchId}
			branchName={branchName}
			variant={variant}
		/>
	);
}
