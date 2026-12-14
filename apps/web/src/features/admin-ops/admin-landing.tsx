"use client";

import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@jamcas-boutique/ui/components/card";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import type { Route } from "next";
import Link from "next/link";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { visibleAdminSections } from "./access";
import { AdminPageHeader } from "./admin-ui";
import { useAdminAccount } from "./use-admin-ops";

/**
 * Administration landing page. Sections are filtered by the signed-in
 * account's roles; the API still authorizes every procedure.
 */
export function AdminLanding() {
	const account = useAdminAccount();
	const roles = account.data?.roles ?? [];
	const sections = visibleAdminSections(roles);

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Administration"
				description="Manage the boutique's catalogue, branches, staff and reporting."
			/>

			{account.isPending ? (
				<div
					role="status"
					aria-busy="true"
					className="grid gap-4 sm:grid-cols-2"
				>
					<Skeleton className="h-32 w-full" />
					<Skeleton className="h-32 w-full" />
				</div>
			) : account.error ? (
				<StaffErrorState
					error={account.error}
					title="Could not load your access"
					onRetry={() => account.refetch()}
				/>
			) : roles.length === 0 ? (
				<section
					role="status"
					className="border-border bg-muted/40 space-y-1 border p-4 text-sm"
				>
					<h2 className="text-base font-semibold">Not authorized</h2>
					<p>
						Your account does not have a staff role. Ask the owner to grant you
						access.
					</p>
				</section>
			) : sections.length === 0 ? (
				<section
					role="status"
					className="border-border bg-muted/40 space-y-1 border p-4 text-sm"
				>
					<h2 className="text-base font-semibold">No admin tools</h2>
					<p>
						Your staff role does not include administration tools. Use the
						workspace links for day-to-day operations.
					</p>
				</section>
			) : (
				<ul className="grid gap-4 sm:grid-cols-2">
					{sections.map((section) => (
						<li key={section.href}>
							<Card className="h-full">
								<CardHeader>
									<CardTitle>{section.title}</CardTitle>
									<CardDescription>{section.description}</CardDescription>
								</CardHeader>
								<CardContent>
									<Link
										href={section.href as Route}
										className={buttonVariants({ variant: "outline" })}
									>
										Open {section.title}
									</Link>
								</CardContent>
							</Card>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
