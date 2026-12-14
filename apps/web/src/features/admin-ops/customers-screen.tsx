"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { formatKes } from "@/lib/money";

import { AdminPageHeader, Pagination } from "./admin-ui";
import { formatAdminDate, formatAdminDateTime, statusLabel } from "./format";
import type { CustomerSummary } from "./types";
import { useAdminCustomer, useAdminCustomers } from "./use-admin-ops";

const PAGE_SIZE = 20;

function CustomerDetailDialog({
	customerProfileId,
	onClose,
}: {
	customerProfileId: string;
	onClose: () => void;
}) {
	const detail = useAdminCustomer(customerProfileId);

	return (
		<Dialog open title="Customer details" onClose={onClose}>
			{detail.isPending ? (
				<div role="status" aria-busy="true">
					<Skeleton className="h-40 w-full" />
				</div>
			) : detail.error ? (
				<StaffErrorState
					error={detail.error}
					title="Could not load customer"
					onRetry={() => detail.refetch()}
				/>
			) : detail.data ? (
				<div className="space-y-4 text-sm">
					<div className="space-y-1">
						<p className="text-base font-semibold">
							{detail.data.fullName ?? detail.data.displayName}
						</p>
						<p className="text-muted-foreground">{detail.data.email}</p>
						<p>{detail.data.phone ?? "No phone saved"}</p>
						<p className="text-muted-foreground text-xs">
							Joined {formatAdminDate(detail.data.createdAt)} ·{" "}
							{detail.data.engagementOptOut
								? "Opted out of engagement tracking"
								: "Engagement tracking on"}
						</p>
					</div>

					<div className="flex flex-wrap gap-2">
						<span className="border px-2 py-1 text-xs">
							{detail.data.reservationCount} reservations
						</span>
						<span className="border px-2 py-1 text-xs">
							{detail.data.saleCount} sales
						</span>
					</div>

					<section className="space-y-2">
						<h3 className="font-medium">Recent reservations</h3>
						{detail.data.recentReservations.length === 0 ? (
							<p className="text-muted-foreground text-xs">
								No reservations yet.
							</p>
						) : (
							<ul className="space-y-1">
								{detail.data.recentReservations.map((reservation) => (
									<li key={reservation.id} className="flex flex-wrap gap-2">
										<span className="font-medium">{reservation.reference}</span>
										<span>{statusLabel(reservation.status)}</span>
										<span className="text-muted-foreground text-xs">
											{formatAdminDateTime(reservation.createdAt)}
										</span>
									</li>
								))}
							</ul>
						)}
					</section>

					<section className="space-y-2">
						<h3 className="font-medium">Recent sales</h3>
						{detail.data.recentSales.length === 0 ? (
							<p className="text-muted-foreground text-xs">No sales yet.</p>
						) : (
							<ul className="space-y-1">
								{detail.data.recentSales.map((sale) => (
									<li key={sale.id} className="flex flex-wrap gap-2">
										<span className="font-medium">{sale.reference}</span>
										<span>{statusLabel(sale.status)}</span>
										<span>{formatKes(sale.totalMinor)}</span>
										{sale.balanceDueMinor > 0 ? (
											<span className="text-destructive">
												Balance {formatKes(sale.balanceDueMinor)}
											</span>
										) : null}
										<span className="text-muted-foreground text-xs">
											{formatAdminDateTime(sale.createdAt)}
										</span>
									</li>
								))}
							</ul>
						)}
					</section>
				</div>
			) : null}
		</Dialog>
	);
}

function customerName(customer: CustomerSummary): string {
	return customer.fullName ?? customer.displayName;
}

/** Read-only customer directory for OWNER/MANAGER (A-007). */
export function CustomersScreen() {
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [offset, setOffset] = useState(0);
	const [selectedId, setSelectedId] = useState<string | null>(null);

	const customers = useAdminCustomers({
		search: search === "" ? undefined : search,
		limit: PAGE_SIZE,
		offset,
	});

	function handleSearch(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSearch(searchInput.trim());
		setOffset(0);
	}

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Customers"
				description="Customer profiles with contact details, reservation and sale counts. This directory is read-only."
			/>

			<form onSubmit={handleSearch} className="flex flex-wrap items-end gap-2">
				<div className="w-full space-y-1 sm:max-w-sm">
					<Label htmlFor="customer-search">Search customers</Label>
					<Input
						id="customer-search"
						value={searchInput}
						onChange={(event) => setSearchInput(event.target.value)}
						placeholder="Name, phone or email"
					/>
				</div>
				<Button type="submit" variant="outline" className="min-h-11">
					Search
				</Button>
			</form>

			{customers.isPending ? (
				<div className="space-y-2">
					<Skeleton className="h-20 w-full" />
					<Skeleton className="h-20 w-full" />
				</div>
			) : customers.error ? (
				<StaffErrorState
					error={customers.error}
					title="Could not load customers"
					onRetry={() => customers.refetch()}
				/>
			) : customers.data.items.length === 0 ? (
				<p className="text-muted-foreground text-sm">No customers found.</p>
			) : (
				<>
					<ul className="space-y-2">
						{customers.data.items.map((customer) => (
							<li
								key={customer.id}
								aria-label={customerName(customer)}
								className="flex flex-wrap items-center justify-between gap-2 border p-3"
							>
								<div className="space-y-1">
									<p className="font-medium">{customerName(customer)}</p>
									<p className="text-muted-foreground text-sm">
										{customer.phone ?? "No phone"} · {customer.email}
									</p>
									<p className="text-xs">
										{customer.reservationCount} reservations ·{" "}
										{customer.saleCount} sales
									</p>
								</div>
								<Button
									type="button"
									variant="outline"
									className="min-h-11"
									onClick={() => setSelectedId(customer.id)}
								>
									View details
								</Button>
							</li>
						))}
					</ul>

					<Pagination
						total={customers.data.total}
						limit={PAGE_SIZE}
						offset={offset}
						onOffsetChange={setOffset}
						isFetching={customers.isFetching}
					/>
				</>
			)}

			{selectedId ? (
				<CustomerDetailDialog
					customerProfileId={selectedId}
					onClose={() => setSelectedId(null)}
				/>
			) : null}
		</div>
	);
}
