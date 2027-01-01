import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsAccount } from "./notifications-account";
import type { NotificationView } from "./types";

const hooks = vi.hoisted(() => ({
	useMyNotifications: vi.fn(),
	useUnreadCount: vi.fn(),
	useMarkNotificationRead: vi.fn(),
	useMarkAllNotificationsRead: vi.fn(),
}));

vi.mock("./use-notifications", () => hooks);

const unread: NotificationView = {
	id: "n1",
	type: "RESERVATION_READY",
	title: "Your outfit is ready",
	body: "Reservation R-123 is ready for pickup.",
	readAt: null,
	createdAt: "2026-12-14T06:00:00.000Z",
};

const read: NotificationView = {
	id: "n2",
	type: "SALE_PAID",
	title: "Payment received",
	body: "We received your payment for order SALE-1.",
	readAt: "2026-12-13T08:00:00.000Z",
	createdAt: "2026-12-13T07:00:00.000Z",
};

function mutationStub() {
	return {
		mutate: vi.fn(),
		isPending: false,
		variables: undefined as { id?: string } | undefined,
		error: null as Error | null,
	};
}

function queryStub(
	overrides: Partial<ReturnType<typeof baseQuery>> = {},
): ReturnType<typeof baseQuery> {
	return { ...baseQuery(), ...overrides };
}

function baseQuery() {
	return {
		isPending: false,
		isError: false,
		error: null as Error | null,
		data: { pages: [[unread, read]] as NotificationView[][] },
		hasNextPage: false,
		isFetchingNextPage: false,
		fetchNextPage: vi.fn(),
		refetch: vi.fn(),
	};
}

let markRead: ReturnType<typeof mutationStub>;
let markAllRead: ReturnType<typeof mutationStub>;

describe("NotificationsAccount", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		markRead = mutationStub();
		markAllRead = mutationStub();
		hooks.useMyNotifications.mockReturnValue(queryStub());
		hooks.useUnreadCount.mockReturnValue({ data: 1 });
		hooks.useMarkNotificationRead.mockReturnValue(markRead);
		hooks.useMarkAllNotificationsRead.mockReturnValue(markAllRead);
	});

	it("shows a loading state", () => {
		hooks.useMyNotifications.mockReturnValue({ isPending: true });

		render(<NotificationsAccount />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		hooks.useMyNotifications.mockReturnValue(
			queryStub({
				isError: true,
				error: new Error("Database unavailable"),
				refetch,
			}),
		);

		render(<NotificationsAccount />);

		expect(
			screen.getByRole("heading", {
				name: "Could not load your notifications",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows the empty state", () => {
		hooks.useMyNotifications.mockReturnValue(
			queryStub({ data: { pages: [[]] } }),
		);

		render(<NotificationsAccount />);

		expect(screen.getByText("No notifications yet")).toBeInTheDocument();
	});

	it("shows an empty state for the unread filter", async () => {
		const user = userEvent.setup();
		hooks.useMyNotifications.mockReturnValue(
			queryStub({ data: { pages: [[]] } }),
		);

		render(<NotificationsAccount />);
		await user.click(screen.getByRole("button", { name: "Unread only" }));

		expect(screen.getByText("No unread notifications")).toBeInTheDocument();
		expect(
			screen.getByTestId("empty-illustration-notifications"),
		).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", { name: "Show all notifications" }),
		);
		expect(screen.getByText("No notifications yet")).toBeInTheDocument();
	});

	it("lists notifications with type labels and unread emphasis", () => {
		render(<NotificationsAccount />);

		expect(screen.getByText("Reservation ready")).toBeInTheDocument();
		expect(screen.getByText("Online sale paid")).toBeInTheDocument();
		expect(screen.getByText("Your outfit is ready")).toBeInTheDocument();
		expect(screen.getByText("Payment received")).toBeInTheDocument();
		expect(screen.getByText("Unread")).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: "Mark read" })).toHaveLength(
			1,
		);
		expect(screen.getAllByTitle(/2026/)).toHaveLength(2);
	});

	it("marks a single notification read", async () => {
		const user = userEvent.setup();
		render(<NotificationsAccount />);

		await user.click(screen.getByRole("button", { name: "Mark read" }));

		expect(markRead.mutate).toHaveBeenCalledWith({ id: "n1" });
	});

	it("marks all notifications read", async () => {
		const user = userEvent.setup();
		hooks.useUnreadCount.mockReturnValue({ data: 3 });
		render(<NotificationsAccount />);

		await user.click(screen.getByRole("button", { name: "Mark all read" }));

		expect(markAllRead.mutate).toHaveBeenCalledTimes(1);
	});

	it("disables mark all read when nothing is unread", () => {
		hooks.useUnreadCount.mockReturnValue({ data: 0 });

		render(<NotificationsAccount />);

		expect(
			screen.getByRole("button", { name: "Mark all read" }),
		).toBeDisabled();
	});

	it("toggles the unread-only filter", async () => {
		const user = userEvent.setup();
		render(<NotificationsAccount />);

		const filter = screen.getByRole("button", { name: "Unread only" });
		expect(filter).toHaveAttribute("aria-pressed", "false");

		await user.click(filter);

		expect(filter).toHaveAttribute("aria-pressed", "true");
		expect(hooks.useMyNotifications).toHaveBeenLastCalledWith({
			unreadOnly: true,
		});
	});

	it("loads the next page", async () => {
		const user = userEvent.setup();
		const fetchNextPage = vi.fn();
		hooks.useMyNotifications.mockReturnValue(
			queryStub({ hasNextPage: true, fetchNextPage }),
		);

		render(<NotificationsAccount />);
		await user.click(screen.getByRole("button", { name: "Load more" }));

		expect(fetchNextPage).toHaveBeenCalledTimes(1);
	});

	it("hides load more on the last page", () => {
		render(<NotificationsAccount />);

		expect(
			screen.queryByRole("button", { name: "Load more" }),
		).not.toBeInTheDocument();
	});
});
