import { LoyaltyAccount } from "@/features/loyalty/loyalty-account";

export default function AccountLoyaltyPage() {
	return (
		<div className="max-w-3xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My loyalty points</h1>
				<p className="text-muted-foreground text-sm">
					Your points balance, how earning and redemption work, and every ledger
					entry.
				</p>
			</div>
			<LoyaltyAccount />
		</div>
	);
}
