import { describe, expect, it } from "vitest";

import {
	formatNotificationDateTime,
	formatRelativeTime,
	formatUnreadBadge,
	notificationTypeLabel,
} from "./format";

describe("formatUnreadBadge", () => {
	it("renders nothing at zero", () => {
		expect(formatUnreadBadge(0)).toBe("");
		expect(formatUnreadBadge(-1)).toBe("");
	});

	it("shows the count up to the cap", () => {
		expect(formatUnreadBadge(1)).toBe("1");
		expect(formatUnreadBadge(9)).toBe("9");
	});

	it("caps larger counts at 9+", () => {
		expect(formatUnreadBadge(10)).toBe("9+");
		expect(formatUnreadBadge(120)).toBe("9+");
	});
});

describe("formatRelativeTime", () => {
	const now = new Date("2026-12-14T09:00:00.000Z");

	it("handles a missing or invalid date", () => {
		expect(formatRelativeTime(null, now)).toBe("—");
		expect(formatRelativeTime("not-a-date", now)).toBe("—");
	});

	it("formats seconds, minutes, hours and days", () => {
		expect(formatRelativeTime("2026-12-14T08:59:30.000Z", now)).toBe(
			"Just now",
		);
		expect(formatRelativeTime("2026-12-14T08:55:00.000Z", now)).toBe(
			"5 min ago",
		);
		expect(formatRelativeTime("2026-12-14T06:00:00.000Z", now)).toBe("3 h ago");
		expect(formatRelativeTime("2026-12-12T09:00:00.000Z", now)).toBe("2 d ago");
	});

	it("falls back to the absolute date after a week", () => {
		expect(formatRelativeTime("2026-11-01T09:00:00.000Z", now)).toContain(
			"2026",
		);
	});
});

describe("notificationTypeLabel", () => {
	it("labels known and unknown types", () => {
		expect(notificationTypeLabel("RESERVATION_READY")).toBe(
			"Reservation ready",
		);
		expect(notificationTypeLabel("SOMETHING_NEW")).toBe("Notification");
	});
});

describe("formatNotificationDateTime", () => {
	it("formats dates and guards invalid values", () => {
		expect(formatNotificationDateTime("2026-12-14T09:00:00.000Z")).toMatch(
			/2026/,
		);
		expect(formatNotificationDateTime(undefined)).toBe("—");
	});
});
