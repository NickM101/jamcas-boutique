"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Card,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@jamcas-boutique/ui/components/card";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";

import { useTRPC } from "@/utils/trpc";

export function OccasionIndex() {
	const trpc = useTRPC();
	const occasions = useQuery(trpc.catalogue.listOccasions.queryOptions());

	if (occasions.isPending) {
		return (
			<div role="status" aria-busy="true">
				<span className="sr-only">Loading occasions</span>
				<div className="grid grid-cols-2 gap-3 md:grid-cols-3">
					{Array.from({ length: 4 }, (_, index) => (
						<Skeleton key={index} className="h-20 w-full" />
					))}
				</div>
			</div>
		);
	}

	if (occasions.isError) {
		return (
			<div role="alert" className="space-y-3">
				<p className="text-sm font-medium">We couldn’t load occasions.</p>
				<p className="text-muted-foreground text-sm">
					{occasions.error.message}
				</p>
				<Button
					type="button"
					variant="outline"
					onClick={() => occasions.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	if (occasions.data.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No occasions yet</EmptyTitle>
					<EmptyDescription>
						Check back soon; the boutique is still adding collections.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<div className="grid grid-cols-2 gap-3 md:grid-cols-3">
			{occasions.data.map((occasion) => (
				<Link
					key={occasion.id}
					href={`/occasions/${occasion.slug}` as Route}
					className="focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
				>
					<Card className="h-full transition-shadow hover:shadow-md">
						<CardHeader>
							<CardTitle className="text-base">{occasion.name}</CardTitle>
							<CardDescription>
								{occasion.description ?? "Pieces styled for this occasion."}
							</CardDescription>
						</CardHeader>
					</Card>
				</Link>
			))}
		</div>
	);
}
