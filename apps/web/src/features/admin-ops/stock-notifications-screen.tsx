"use client";

import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";

import { AdminPageHeader, Pagination } from "./admin-ui";
import { formatAdminDateTime } from "./format";
import { useStockNotificationRequests } from "./use-admin-ops";

const PAGE_SIZE = 20;

/** International WhatsApp link; local numbers get the Kenyan country code. */
function whatsappHref(phone: string): string {
	const digits = phone.replace(/\D/g, "");
	return `https://wa.me/${digits.startsWith("0") ? `254${digits.slice(1)}` : digits}`;
}

/** OWNER/MANAGER view of "notify me" requests for out-of-stock sizes. */
export function StockNotificationsScreen() {
	const [offset, setOffset] = useState(0);
	const requests = useStockNotificationRequests({
		limit: PAGE_SIZE,
		offset,
	});

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Stock requests"
				description="Customers who asked to be told on WhatsApp when a size is back in stock."
			/>

			{requests.isPending ? (
				<div className="space-y-2">
					<Skeleton className="h-20 w-full" />
					<Skeleton className="h-20 w-full" />
				</div>
			) : requests.error ? (
				<StaffErrorState
					error={requests.error}
					title="Could not load stock requests"
					onRetry={() => requests.refetch()}
				/>
			) : requests.data.items.length === 0 ? (
				<p className="text-muted-foreground text-sm">No stock requests yet.</p>
			) : (
				<>
					<ul className="space-y-2">
						{requests.data.items.map((request) => (
							<li
								key={request.id}
								className="flex flex-wrap items-center justify-between gap-3 border p-3"
							>
								<div className="min-w-0 space-y-1">
									<p className="font-medium">{request.productName}</p>
									<p className="text-muted-foreground text-sm">
										{request.styleNumber} · Size {request.size} ·{" "}
										{formatAdminDateTime(request.createdAt)}
									</p>
								</div>
								<div className="flex flex-wrap items-center gap-2">
									<a
										href={whatsappHref(request.phone)}
										target="_blank"
										rel="noreferrer"
										className={buttonVariants({
											variant: "outline",
											className: "min-h-11",
										})}
									>
										WhatsApp {request.phone}
									</a>
									<Link
										href={`/products/${request.slug}` as Route}
										className={buttonVariants({
											variant: "ghost",
											className: "min-h-11",
										})}
									>
										View product
									</Link>
								</div>
							</li>
						))}
					</ul>

					<Pagination
						total={requests.data.total}
						limit={PAGE_SIZE}
						offset={offset}
						onOffsetChange={setOffset}
						isFetching={requests.isFetching}
					/>
				</>
			)}
		</div>
	);
}
