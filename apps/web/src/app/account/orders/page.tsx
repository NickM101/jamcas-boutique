import { AccountOrders } from "@/features/checkout/account-orders";

export default function AccountOrdersPage() {
	return (
		<div className="w-full space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My purchases</h1>
				<p className="text-muted-foreground max-w-2xl text-sm">
					Your online and in-store purchases, their payment status and next
					step. Open a purchase to pay or see its items and collection details.
				</p>
			</div>
			<AccountOrders />
		</div>
	);
}
