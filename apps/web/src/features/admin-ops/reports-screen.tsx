"use client";

import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { formatKes } from "@/lib/money";

import { AdminPageHeader, SELECT_CLASS } from "./admin-ui";
import {
	channelLabel,
	dateRangeFromInputs,
	daysAgoInput,
	statusLabel,
	toDateInput,
} from "./format";
import {
	useAdminBranches,
	useOutstandingSales,
	useReservationsByStatus,
	useSalesSummary,
	useTopProducts,
} from "./use-admin-ops";

function Section({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: React.ReactNode;
}) {
	const id = `report-${title.toLowerCase().replaceAll(" ", "-")}`;
	return (
		<section aria-labelledby={id} className="space-y-3 border p-4">
			<div>
				<h2 id={id} className="text-lg font-semibold">
					{title}
				</h2>
				{description ? (
					<p className="text-muted-foreground text-xs">{description}</p>
				) : null}
			</div>
			{children}
		</section>
	);
}

function EmptyReport({ message }: { message: string }) {
	return <p className="text-muted-foreground text-sm">{message}</p>;
}

export function ReportsScreen() {
	const [from, setFrom] = useState(() => daysAgoInput(30));
	const [to, setTo] = useState(() => toDateInput(new Date()));
	const [branchId, setBranchId] = useState("");

	const branches = useAdminBranches();
	const range = dateRangeFromInputs(from, to);

	const summary = useSalesSummary(range, branchId);
	const topProducts = useTopProducts(range, branchId);
	const outstanding = useOutstandingSales(branchId);
	const reservations = useReservationsByStatus(range, branchId);

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Reports"
				description="Read-only sales and reservation aggregates for a date range."
			/>

			<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				<div className="space-y-1">
					<Label htmlFor="report-from">From</Label>
					<Input
						id="report-from"
						type="date"
						value={from}
						onChange={(event) => setFrom(event.target.value)}
					/>
				</div>
				<div className="space-y-1">
					<Label htmlFor="report-to">To</Label>
					<Input
						id="report-to"
						type="date"
						value={to}
						onChange={(event) => setTo(event.target.value)}
					/>
				</div>
				<div className="space-y-1">
					<Label htmlFor="report-branch">Branch</Label>
					<select
						id="report-branch"
						value={branchId}
						onChange={(event) => setBranchId(event.target.value)}
						className={SELECT_CLASS}
					>
						<option value="">All branches</option>
						{(branches.data ?? []).map((branch) => (
							<option key={branch.id} value={branch.id}>
								{branch.name}
							</option>
						))}
					</select>
				</div>
			</div>

			{range === null ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					Choose a valid date range: both dates are required and the start must
					be on or before the end.
				</p>
			) : null}

			{range ? (
				<>
					<Section title="Sales summary">
						{summary.isPending ? (
							<Skeleton className="h-32 w-full" />
						) : summary.error ? (
							<StaffErrorState
								error={summary.error}
								title="Could not load the sales summary"
								onRetry={() => summary.refetch()}
							/>
						) : summary.data ? (
							<div className="space-y-4">
								<dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
									{(
										[
											["Sales", String(summary.data.totals.saleCount)],
											["Gross", formatKes(summary.data.totals.grossMinor)],
											[
												"Discounts",
												formatKes(summary.data.totals.discountsMinor),
											],
											["Paid", formatKes(summary.data.totals.paidMinor)],
											[
												"Outstanding",
												formatKes(summary.data.totals.outstandingMinor),
											],
										] as const
									).map(([label, value]) => (
										<div key={label}>
											<dt className="text-muted-foreground text-xs">{label}</dt>
											<dd className="font-medium tabular-nums">{value}</dd>
										</div>
									))}
								</dl>

								{summary.data.byBranch.length === 0 ? (
									<EmptyReport message="No settled sales in this range." />
								) : (
									<div className="overflow-x-auto">
										<table className="w-full min-w-[36rem] text-sm">
											<caption className="sr-only">Sales by branch</caption>
											<thead className="bg-muted/50 text-left">
												<tr>
													<th scope="col" className="p-2 font-medium">
														Branch
													</th>
													<th scope="col" className="p-2 font-medium">
														Sales
													</th>
													<th scope="col" className="p-2 font-medium">
														Gross
													</th>
													<th scope="col" className="p-2 font-medium">
														Paid
													</th>
													<th scope="col" className="p-2 font-medium">
														Outstanding
													</th>
												</tr>
											</thead>
											<tbody>
												{summary.data.byBranch.map((row) => (
													<tr key={row.branchId} className="border-t">
														<td className="p-2">{row.branchName}</td>
														<td className="p-2 tabular-nums">
															{row.saleCount}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.grossMinor)}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.paidMinor)}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.outstandingMinor)}
														</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								)}

								{summary.data.byChannel.length > 0 ? (
									<div className="overflow-x-auto">
										<table className="w-full min-w-[24rem] text-sm">
											<caption className="sr-only">Sales by channel</caption>
											<thead className="bg-muted/50 text-left">
												<tr>
													<th scope="col" className="p-2 font-medium">
														Channel
													</th>
													<th scope="col" className="p-2 font-medium">
														Sales
													</th>
													<th scope="col" className="p-2 font-medium">
														Gross
													</th>
													<th scope="col" className="p-2 font-medium">
														Paid
													</th>
												</tr>
											</thead>
											<tbody>
												{summary.data.byChannel.map((row) => (
													<tr key={row.channel} className="border-t">
														<td className="p-2">{channelLabel(row.channel)}</td>
														<td className="p-2 tabular-nums">
															{row.saleCount}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.grossMinor)}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.paidMinor)}
														</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								) : null}

								{summary.data.byDay.length > 0 ? (
									<div className="overflow-x-auto">
										<table className="w-full min-w-[24rem] text-sm">
											<caption className="sr-only">Sales by day</caption>
											<thead className="bg-muted/50 text-left">
												<tr>
													<th scope="col" className="p-2 font-medium">
														Day
													</th>
													<th scope="col" className="p-2 font-medium">
														Sales
													</th>
													<th scope="col" className="p-2 font-medium">
														Gross
													</th>
													<th scope="col" className="p-2 font-medium">
														Paid
													</th>
												</tr>
											</thead>
											<tbody>
												{summary.data.byDay.map((row) => (
													<tr key={row.day} className="border-t">
														<td className="p-2 tabular-nums">{row.day}</td>
														<td className="p-2 tabular-nums">
															{row.saleCount}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.grossMinor)}
														</td>
														<td className="p-2 tabular-nums">
															{formatKes(row.paidMinor)}
														</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								) : null}
							</div>
						) : null}
					</Section>

					<Section title="Top products">
						{topProducts.isPending ? (
							<Skeleton className="h-24 w-full" />
						) : topProducts.error ? (
							<StaffErrorState
								error={topProducts.error}
								title="Could not load top products"
								onRetry={() => topProducts.refetch()}
							/>
						) : (topProducts.data ?? []).length === 0 ? (
							<EmptyReport message="No products sold in this range." />
						) : (
							<div className="overflow-x-auto">
								<table className="w-full min-w-[28rem] text-sm">
									<caption className="sr-only">Top products</caption>
									<thead className="bg-muted/50 text-left">
										<tr>
											<th scope="col" className="p-2 font-medium">
												Product
											</th>
											<th scope="col" className="p-2 font-medium">
												SKU
											</th>
											<th scope="col" className="p-2 font-medium">
												Qty
											</th>
											<th scope="col" className="p-2 font-medium">
												Revenue
											</th>
										</tr>
									</thead>
									<tbody>
										{(topProducts.data ?? []).map((row) => (
											<tr key={row.variantId} className="border-t">
												<td className="p-2">{row.productName}</td>
												<td className="p-2">{row.sku}</td>
												<td className="p-2 tabular-nums">{row.quantitySold}</td>
												<td className="p-2 tabular-nums">
													{formatKes(row.revenueMinor)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
					</Section>

					<Section title="Reservations by status">
						{reservations.isPending ? (
							<Skeleton className="h-20 w-full" />
						) : reservations.error ? (
							<StaffErrorState
								error={reservations.error}
								title="Could not load reservations"
								onRetry={() => reservations.refetch()}
							/>
						) : (reservations.data ?? []).length === 0 ? (
							<EmptyReport message="No reservations in this range." />
						) : (
							<ul className="flex flex-wrap gap-2 text-sm">
								{(reservations.data ?? []).map((row) => (
									<li key={row.status} className="border px-3 py-1">
										{statusLabel(row.status)}:{" "}
										<span className="font-medium tabular-nums">
											{row.total}
										</span>
									</li>
								))}
							</ul>
						)}
					</Section>
				</>
			) : null}

			<Section
				title="Outstanding balances"
				description="All unpaid or partly paid sales, oldest first."
			>
				{outstanding.isPending ? (
					<Skeleton className="h-20 w-full" />
				) : outstanding.error ? (
					<StaffErrorState
						error={outstanding.error}
						title="Could not load outstanding balances"
						onRetry={() => outstanding.refetch()}
					/>
				) : (outstanding.data ?? []).length === 0 ? (
					<EmptyReport message="No outstanding balances." />
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-[32rem] text-sm">
							<caption className="sr-only">Outstanding balances</caption>
							<thead className="bg-muted/50 text-left">
								<tr>
									<th scope="col" className="p-2 font-medium">
										Sale
									</th>
									<th scope="col" className="p-2 font-medium">
										Branch
									</th>
									<th scope="col" className="p-2 font-medium">
										Customer
									</th>
									<th scope="col" className="p-2 font-medium">
										Balance
									</th>
								</tr>
							</thead>
							<tbody>
								{(outstanding.data ?? []).map((sale) => (
									<tr key={sale.id} className="border-t">
										<td className="p-2">{sale.reference}</td>
										<td className="p-2">{sale.branchName}</td>
										<td className="p-2">
											{sale.customerName ??
												sale.customerAccountName ??
												"Walk-in"}
										</td>
										<td className="p-2 tabular-nums">
											{formatKes(sale.balanceDueMinor)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</Section>
		</div>
	);
}
