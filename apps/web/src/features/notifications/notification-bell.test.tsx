import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "./notification-bell";

const mocks = vi.hoisted(() => ({
	useUnreadCount: vi.fn(),
	useSession: vi.fn(),
}));

vi.mock("./use-notifications", () => ({
	useUnreadCount: mocks.useUnreadCount,
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: mocks.useSession },
}));

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...props
	}: { href: unknown; children: ReactNode } & Record<string, unknown>) => (
		<a href={typeof href === "string" ? href : "#"} {...props}>
			{children}
		</a>
	),
}));

function signedIn() {
	mocks.useSession.mockReturnValue({
		isPending: false,
		data: { user: { name: "Amina" } },
	});
}

describe("NotificationBell", () => {
	beforeEach(() => {
		mocks.useSession.mockReset();
		mocks.useUnreadCount.mockReset();
		mocks.useUnreadCount.mockReturnValue({ data: 0 });
	});

	it("is hidden for guests and does not fetch a count", () => {
		mocks.useSession.mockReturnValue({ isPending: false, data: null });

		render(<NotificationBell />);

		expect(
			screen.queryByRole("link", { name: /Notifications/ }),
		).not.toBeInTheDocument();
		expect(mocks.useUnreadCount).toHaveBeenCalledWith({ enabled: false });
	});

	it("is hidden while the session is loading", () => {
		mocks.useSession.mockReturnValue({ isPending: true, data: undefined });

		render(<NotificationBell />);

		expect(
			screen.queryByRole("link", { name: /Notifications/ }),
		).not.toBeInTheDocument();
	});

	it("links to the inbox without a badge at zero unread", () => {
		signedIn();

		render(<NotificationBell />);

		const link = screen.getByRole("link", { name: "Notifications" });
		expect(link).toHaveAttribute("href", "/account/notifications");
		expect(link.textContent).toBe("");
	});

	it("shows the unread count in the badge and the label", () => {
		signedIn();
		mocks.useUnreadCount.mockReturnValue({ data: 3 });

		render(<NotificationBell />);

		const link = screen.getByRole("link", {
			name: "Notifications, 3 unread",
		});
		expect(link).toHaveTextContent("3");
	});

	it("caps the badge at 9+", () => {
		signedIn();
		mocks.useUnreadCount.mockReturnValue({ data: 12 });

		render(<NotificationBell />);

		expect(
			screen.getByRole("link", { name: "Notifications, 12 unread" }),
		).toHaveTextContent("9+");
	});
});
