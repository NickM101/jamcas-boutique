import { NotificationsAccount } from "@/features/notifications/notifications-account";

export default function AccountNotificationsPage() {
	return (
		<div className="max-w-3xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">Notifications</h1>
				<p className="text-muted-foreground text-sm">
					Updates about your reservations, purchases, payments and appointments.
				</p>
			</div>
			<NotificationsAccount />
		</div>
	);
}
