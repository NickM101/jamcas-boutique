import { Button } from "@jamcas-boutique/ui/components/button";

import { getErrorCode, getErrorMessage } from "../_lib/errors";

type StaffErrorStateProps = {
	error: unknown;
	title?: string;
	onRetry?: () => void;
};

/**
 * Staff-facing error surface. FORBIDDEN and UNAUTHORIZED get explicit copy
 * because the API, not the client, decides who may act.
 */
export function StaffErrorState({
	error,
	title,
	onRetry,
}: StaffErrorStateProps) {
	const code = getErrorCode(error);
	const message = getErrorMessage(error);

	if (code === "FORBIDDEN") {
		return (
			<section
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-2 border p-4"
			>
				<h2 className="text-base font-semibold">Not authorized</h2>
				<p className="text-sm">
					Your account does not have a staff role for this branch. Ask the owner
					to grant you inventory access.
				</p>
				<p className="text-muted-foreground text-xs">{message}</p>
			</section>
		);
	}

	if (code === "UNAUTHORIZED") {
		return (
			<section
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-2 border p-4"
			>
				<h2 className="text-base font-semibold">Session expired</h2>
				<p className="text-sm">Please sign in again to continue.</p>
				<a
					href="/login"
					className="bg-primary text-primary-foreground inline-flex min-h-11 items-center justify-center px-4 text-sm font-medium"
				>
					Sign in
				</a>
			</section>
		);
	}

	return (
		<section
			role="alert"
			className="border-destructive/40 bg-destructive/5 space-y-2 border p-4"
		>
			<h2 className="text-base font-semibold">
				{title ?? "Something went wrong"}
			</h2>
			<p className="text-sm">{message}</p>
			{onRetry ? (
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onRetry}
				>
					Try again
				</Button>
			) : null}
		</section>
	);
}
