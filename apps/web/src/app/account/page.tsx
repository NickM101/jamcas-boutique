import { AccountDetails } from "@/features/account/account-details";

export default function AccountPage() {
	return (
		<div className="max-w-6xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My account</h1>
				<p className="text-muted-foreground text-sm">
					Update your details, email and password, and see your account at a
					glance.
				</p>
			</div>
			<AccountDetails />
		</div>
	);
}
