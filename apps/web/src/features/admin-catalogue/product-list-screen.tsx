"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage, isForbidden } from "@/app/staff/_lib/errors";
import { formatKes } from "@/lib/money";

import { AdminTabs } from "./admin-tabs";
import { ConfirmDialog } from "./confirm-dialog";
import { StatusBadge } from "./status-badge";
import type { AdminProductListItem } from "./types";
import { useAdminProducts, useSetProductActive } from "./use-admin-catalogue";

const PAGE_SIZE = 20;

type ActiveFilter = "all" | "active" | "inactive";

function ListSkeleton() {
	return (
		<div className="space-y-2" role="status" aria-busy="true">
			<span className="sr-only">Loading products</span>
			<Skeleton className="h-24 w-full" />
			<Skeleton className="h-24 w-full" />
			<Skeleton className="h-24 w-full" />
		</div>
	);
}

export function ProductListScreen() {
	const [search, setSearch] = useState("");
	const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
	const [offset, setOffset] = useState(0);
	const [pendingDeactivate, setPendingDeactivate] =
		useState<AdminProductListItem | null>(null);

	const trimmedSearch = search.trim();
	const products = useAdminProducts({
		...(trimmedSearch ? { search: trimmedSearch } : {}),
		...(activeFilter === "all" ? {} : { active: activeFilter === "active" }),
		limit: PAGE_SIZE,
		offset,
	});
	const setActive = useSetProductActive();

	const items = products.data?.items ?? [];
	const total = products.data?.total ?? 0;
	const forbidden = products.error ? isForbidden(products.error) : false;
	const hasFilters = trimmedSearch !== "" || activeFilter !== "all";
	const rangeStart = total === 0 ? 0 : offset + 1;
	const rangeEnd = Math.min(offset + items.length, total);

	return (
		<div className="space-y-6">
			<AdminTabs current="catalogue" />

			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="text-2xl font-semibold">Catalogue</h1>
					<p className="text-muted-foreground text-sm">
						Products, variants, prices and images. Deactivate to hide a piece;
						nothing is deleted.
					</p>
				</div>
				{forbidden ? null : (
					<Link
						href="/staff/admin/catalogue/new"
						className="bg-primary text-primary-foreground hover:bg-primary/80 inline-flex min-h-11 items-center justify-center px-4 text-sm font-medium"
					>
						New product
					</Link>
				)}
			</div>

			<section
				aria-label="Product filters"
				className="grid gap-4 sm:grid-cols-[1fr_12rem]"
			>
				<div className="space-y-2">
					<Label htmlFor="product-search" className="text-sm">
						Search
					</Label>
					<Input
						id="product-search"
						type="search"
						value={search}
						onChange={(event) => {
							setSearch(event.target.value);
							setOffset(0);
						}}
						placeholder="Name, style number or description"
						className="h-11"
					/>
				</div>
				<div className="space-y-2">
					<Label htmlFor="product-active-filter" className="text-sm">
						Status
					</Label>
					<select
						id="product-active-filter"
						value={activeFilter}
						onChange={(event) => {
							setActiveFilter(event.target.value as ActiveFilter);
							setOffset(0);
						}}
						className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1"
					>
						<option value="all">All products</option>
						<option value="active">Active only</option>
						<option value="inactive">Inactive only</option>
					</select>
				</div>
			</section>

			{setActive.error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{getErrorMessage(setActive.error)}
				</p>
			) : null}

			{products.isPending ? (
				<ListSkeleton />
			) : products.error ? (
				<StaffErrorState
					error={products.error}
					title={forbidden ? undefined : "Could not load products"}
					onRetry={forbidden ? undefined : () => products.refetch()}
				/>
			) : items.length === 0 ? (
				<div className="border p-6 text-center">
					<p className="font-medium">
						{hasFilters
							? "No products match your filters."
							: "No products yet."}
					</p>
					<p className="text-muted-foreground mt-1 text-sm">
						{hasFilters
							? "Try a different search or status."
							: "Create the first product to start selling it."}
					</p>
					{!hasFilters ? (
						<Link
							href="/staff/admin/catalogue/new"
							className="border-border hover:bg-muted mt-4 inline-flex min-h-11 items-center border px-4 text-sm font-medium"
						>
							New product
						</Link>
					) : null}
				</div>
			) : (
				<ul className="space-y-2" aria-label="Products">
					{items.map((product) => (
						<li key={product.id} className="border p-4">
							<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<Link
											href={`/staff/admin/catalogue/${product.id}` as Route}
											className="hover:underline"
										>
											<span className="font-medium">{product.name}</span>
										</Link>
										<StatusBadge active={product.active} />
									</div>
									<p className="text-muted-foreground mt-1 text-sm">
										{product.styleNumber} · {product.category.name} ·{" "}
										{formatKes(product.basePriceMinor)}
									</p>
								</div>
								<div className="flex flex-wrap gap-2">
									<Link
										href={`/staff/admin/catalogue/${product.id}` as Route}
										className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
									>
										Edit
									</Link>
									{product.active ? (
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											onClick={() => setPendingDeactivate(product)}
										>
											Deactivate
										</Button>
									) : (
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											disabled={setActive.isPending}
											onClick={() =>
												setActive.mutate({
													productId: product.id,
													active: true,
												})
											}
										>
											Activate
										</Button>
									)}
								</div>
							</div>
						</li>
					))}
				</ul>
			)}

			{total > 0 ? (
				<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
					<p className="text-muted-foreground text-sm">
						Showing {rangeStart}–{rangeEnd} of {total}
					</p>
					<div className="flex gap-2">
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							disabled={offset === 0 || products.isFetching}
							onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
						>
							Previous
						</Button>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							disabled={offset + PAGE_SIZE >= total || products.isFetching}
							onClick={() => setOffset(offset + PAGE_SIZE)}
						>
							Next
						</Button>
					</div>
				</div>
			) : null}

			<ConfirmDialog
				open={pendingDeactivate !== null}
				title="Deactivate product?"
				description={
					pendingDeactivate
						? `${pendingDeactivate.name} (${pendingDeactivate.styleNumber}) will be hidden from the shop.`
						: undefined
				}
				confirmLabel="Deactivate"
				destructive
				isPending={setActive.isPending}
				error={setActive.error}
				onCancel={() => setPendingDeactivate(null)}
				onConfirm={() => {
					if (!pendingDeactivate) return;
					setActive.mutate(
						{ productId: pendingDeactivate.id, active: false },
						{ onSuccess: () => setPendingDeactivate(null) },
					);
				}}
			/>
		</div>
	);
}
