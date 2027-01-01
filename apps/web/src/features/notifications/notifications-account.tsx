"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import {
	Banknote,
	Bell,
	CalendarCheck,
	CalendarClock,
	CalendarOff,
	CalendarPlus,
	CalendarX,
	CalendarX2,
	CheckCircle2,
	Clock,
	CreditCard,
	type LucideIcon,
	ShoppingBag,
	ShoppingCart,
} from "lucide-react";
import { useState } from "react";

import { EmptyIllustration } from "@/components/store/empty-illustration";

import {
	formatNotificationDateTime,
	formatRelativeTime,
	notificationTypeLabel,
} from "./format";
import type { NotificationType, NotificationView } from "./types";
import {
	useMarkAllNotificationsRead,
	useMarkNotificationRead,
	useMyNotifications,
	useUnreadCount,
} from "./use-notifications";

const TYPE_ICONS: Record<NotificationType, LucideIcon> = {
	RESERVATION_CONFIRMED: CalendarCheck,
	RESERVATION_READY: CalendarClock,
	RESERVATION_CANCELLED: CalendarX,
	RESERVATION_COMPLETED: CheckCircle2,
	RESERVATION_EXPIRED: CalendarOff,
	RESERVATION_NO_SHOW: CalendarX2,
	SALE_PAID: CreditCard,
	SALE_COMPLETED: ShoppingBag,
	PAYMENT_RECEIVED: Banknote,
	APPOINTMENT_REMINDER: Clock,
	STAFF_NEW_RESERVATION: CalendarPlus,
	STAFF_NEW_ONLINE_SALE: ShoppingCart,
};

function NotificationCard({
	notification,
	markingRead,
	onMarkRead,
}: {
	notification: NotificationView;
	markingRead: boolean;
	onMarkRead: (id: string) => void;
}) {
	const unread = !notification.readAt;
	const Icon = TYPE_ICONS[notification.type] ?? Bell;
	const dateTime =
		notification.createdAt instanceof Date
			? notification.createdAt.toISOString()
			: notification.createdAt;

	return (
		<article
			aria-labelledby={`notification-${notification.id}-title`}
			className={
				unread
					? "border-l-primary bg-muted/20 border border-l-4 p-4"
					: "bg-card border p-4"
			}
		>
			<div className="flex items-start gap-3">
				<span
					aria-hidden="true"
					className={
						unread
							? "bg-primary/10 text-primary grid size-10 shrink-0 place-items-center"
							: "bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center"
					}
				>
					<Icon className="size-5" />
				</span>
				<div className="min-w-0 flex-1 space-y-1">
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<p className="text-muted-foreground text-xs font-medium">
							{notificationTypeLabel(notification.type)}
						</p>
						<time
							dateTime={dateTime}
							title={formatNotificationDateTime(notification.createdAt)}
							className="text-muted-foreground text-xs"
						>
							{formatRelativeTime(notification.createdAt)}
						</time>
					</div>
					<h3
						id={`notification-${notification.id}-title`}
						className={unread ? "font-semibold" : "font-medium"}
					>
						{notification.title}
					</h3>
					<p className="text-muted-foreground text-sm">{notification.body}</p>
					{unread ? (
						<div className="flex flex-wrap items-center gap-2 pt-1">
							<span className="bg-primary/10 text-primary px-1.5 py-0.5 text-[11px] font-medium">
								Unread
							</span>
							<Button
								size="sm"
								variant="outline"
								className="min-h-11"
								disabled={markingRead}
								onClick={() => onMarkRead(notification.id)}
							>
								Mark read
							</Button>
						</div>
					) : null}
				</div>
			</div>
		</article>
	);
}

/**
 * Signed-in customer inbox (N-004): unread-only filter, per-item and bulk
 * mark-read, and offset pagination.
 */
export function NotificationsAccount() {
	const [unreadOnly, setUnreadOnly] = useState(false);
	const notifications = useMyNotifications({ unreadOnly });
	const unread = useUnreadCount();
	const markRead = useMarkNotificationRead();
	const markAllRead = useMarkAllNotificationsRead();

	const items = notifications.data?.pages.flat() ?? [];
	const unreadCount = unread.data ?? 0;
	const mutationError = markRead.error ?? markAllRead.error;

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<Button
					variant={unreadOnly ? "default" : "outline"}
					aria-pressed={unreadOnly}
					className="min-h-11"
					onClick={() => setUnreadOnly((value) => !value)}
				>
					Unread only
				</Button>
				<div className="flex flex-wrap items-center gap-3">
					<p className="text-muted-foreground text-sm" aria-live="polite">
						{unreadCount === 1 ? "1 unread" : `${unreadCount} unread`}
					</p>
					<Button
						variant="outline"
						className="min-h-11"
						disabled={unreadCount === 0 || markAllRead.isPending}
						onClick={() => markAllRead.mutate()}
					>
						{markAllRead.isPending ? "Marking…" : "Mark all read"}
					</Button>
				</div>
			</div>

			{mutationError ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 border p-3 text-sm"
				>
					{mutationError.message}
				</p>
			) : null}

			{notifications.isPending ? (
				<div className="space-y-2" role="status" aria-busy="true">
					<span className="sr-only">Loading notifications</span>
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-24 w-full" />
				</div>
			) : notifications.isError ? (
				<div
					role="alert"
					className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
				>
					<h2 className="text-lg font-semibold">
						Could not load your notifications
					</h2>
					<p className="text-muted-foreground text-sm">
						{notifications.error.message || "Please try again."}
					</p>
					<Button
						variant="outline"
						className="min-h-11"
						onClick={() => notifications.refetch()}
					>
						Try again
					</Button>
				</div>
			) : items.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia>
							<EmptyIllustration kind="notifications" />
						</EmptyMedia>
						<EmptyTitle>
							{unreadOnly ? "No unread notifications" : "No notifications yet"}
						</EmptyTitle>
						<EmptyDescription>
							{unreadOnly
								? "You are all caught up. Turn the filter off to see every notification."
								: "Updates about your reservations, purchases and appointments will appear here."}
						</EmptyDescription>
					</EmptyHeader>
					{unreadOnly ? (
						<EmptyContent>
							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={() => setUnreadOnly(false)}
							>
								Show all notifications
							</Button>
						</EmptyContent>
					) : null}
				</Empty>
			) : (
				<div className="space-y-4">
					<ul className="space-y-3">
						{items.map((notification) => (
							<li key={notification.id}>
								<NotificationCard
									notification={notification}
									markingRead={
										markRead.isPending &&
										markRead.variables?.id === notification.id
									}
									onMarkRead={(id) => markRead.mutate({ id })}
								/>
							</li>
						))}
					</ul>
					{notifications.hasNextPage ? (
						<Button
							variant="outline"
							className="min-h-11 w-full"
							disabled={notifications.isFetchingNextPage}
							onClick={() => notifications.fetchNextPage()}
						>
							{notifications.isFetchingNextPage ? "Loading…" : "Load more"}
						</Button>
					) : null}
				</div>
			)}
		</div>
	);
}
