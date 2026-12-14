"use client";

import { Bell } from "lucide-react";
import Link from "next/link";

import { authClient } from "@/lib/auth-client";

import { formatUnreadBadge } from "./format";
import { useUnreadCount } from "./use-notifications";

/**
 * Header bell for signed-in users. It polls the unread count through
 * `useUnreadCount` and hides itself entirely for guests, so no notification
 * data is requested before sign-in.
 */
export function NotificationBell() {
	const { data: session, isPending } = authClient.useSession();
	const signedIn = Boolean(session?.user);
	const unread = useUnreadCount({ enabled: signedIn });
	const unreadCount = signedIn ? (unread.data ?? 0) : 0;

	if (isPending || !signedIn) {
		return null;
	}

	return (
		<Link
			href="/account/notifications"
			aria-label={
				unreadCount > 0
					? `Notifications, ${unreadCount} unread`
					: "Notifications"
			}
			className="hover:bg-muted focus-visible:ring-ring relative inline-flex min-h-11 items-center gap-1 px-3 text-sm focus-visible:ring-2 focus-visible:outline-none sm:min-h-9"
		>
			<Bell aria-hidden="true" className="size-4" />
			{unreadCount > 0 ? (
				<span
					aria-hidden="true"
					className="bg-primary text-primary-foreground inline-flex min-w-5 items-center justify-center px-1 text-[11px] font-semibold"
				>
					{formatUnreadBadge(unreadCount)}
				</span>
			) : null}
		</Link>
	);
}
