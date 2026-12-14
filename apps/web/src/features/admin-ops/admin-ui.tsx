import { Button } from "@jamcas-boutique/ui/components/button";

export const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1 disabled:opacity-50";

export function AdminPageHeader({
	title,
	description,
}: {
	title: string;
	description?: string;
}) {
	return (
		<div className="space-y-1">
			<h1 className="text-2xl font-semibold">{title}</h1>
			{description ? (
				<p className="text-muted-foreground text-sm">{description}</p>
			) : null}
		</div>
	);
}

export function FieldError({ id, message }: { id?: string; message: string }) {
	return (
		<p id={id} className="text-destructive text-xs">
			{message}
		</p>
	);
}

type PaginationProps = {
	total: number;
	limit: number;
	offset: number;
	onOffsetChange: (offset: number) => void;
	isFetching?: boolean;
};

/** Accessible previous/next pager shared by the admin list screens. */
export function Pagination({
	total,
	limit,
	offset,
	onOffsetChange,
	isFetching = false,
}: PaginationProps) {
	const page = Math.floor(offset / limit) + 1;
	const pageCount = Math.max(1, Math.ceil(total / limit));
	const canGoBack = offset > 0;
	const canGoForward = offset + limit < total;

	return (
		<nav
			aria-label="Pagination"
			className="flex flex-wrap items-center justify-between gap-2 text-sm"
		>
			<p className="text-muted-foreground">
				Page {page} of {pageCount} · {total} total
			</p>
			<div className="flex gap-2">
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					disabled={!canGoBack || isFetching}
					onClick={() => onOffsetChange(Math.max(0, offset - limit))}
				>
					Previous
				</Button>
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					disabled={!canGoForward || isFetching}
					onClick={() => onOffsetChange(offset + limit)}
				>
					Next
				</Button>
			</div>
		</nav>
	);
}
