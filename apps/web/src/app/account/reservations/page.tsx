import { AccountReservations } from "@/features/reservations/account-reservations";

export default function AccountReservationsPage() {
	return (
		<div className="max-w-3xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My reservations</h1>
				<p className="text-muted-foreground text-sm">
					Fitting appointments you have booked. Cancel one to release the held
					items.
				</p>
			</div>
			<AccountReservations />
		</div>
	);
}
