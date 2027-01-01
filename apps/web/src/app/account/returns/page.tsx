import { AccountReturns } from "@/features/returns/account-returns";

export default function AccountReturnsPage() {
	return (
		<div className="max-w-3xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My returns</h1>
				<p className="text-muted-foreground text-sm">
					Return and exchange requests for your completed purchases, their
					refunds and status history.
				</p>
			</div>
			<AccountReturns />
		</div>
	);
}
