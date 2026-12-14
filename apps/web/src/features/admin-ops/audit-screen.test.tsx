import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuditScreen } from "./audit-screen";
import { queryStub } from "./test-helpers";

const hooks = vi.hoisted(() => ({
	useAuditLogs: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

const entry = {
	id: "a1",
	actorUserId: "user-1",
	action: "branch.update",
	entityType: "branch",
	entityId: "b1",
	before: { name: "Old name" },
	after: { name: "New name" },
	createdAt: "2026-12-14T09:00:00.000Z",
};

beforeEach(() => {
	vi.clearAllMocks();
	hooks.useAuditLogs.mockReturnValue(queryStub({ items: [entry], total: 1 }));
});

describe("AuditScreen", () => {
	it("renders the audit table with actor, action and entity", () => {
		render(<AuditScreen />);

		expect(screen.getByText("branch.update")).toBeInTheDocument();
		expect(screen.getByText("branch")).toBeInTheDocument();
		expect(screen.getByText("user-1")).toBeInTheDocument();
		expect(screen.getByText("b1")).toBeInTheDocument();
	});

	it("filters by entity type", async () => {
		const user = userEvent.setup();
		render(<AuditScreen />);

		await user.type(screen.getByLabelText("Entity type"), "user_role");
		await user.click(screen.getByRole("button", { name: "Filter" }));

		expect(hooks.useAuditLogs).toHaveBeenLastCalledWith({
			entityType: "user_role",
			limit: 20,
			offset: 0,
		});
	});

	it("expands before/after details", async () => {
		const user = userEvent.setup();
		render(<AuditScreen />);

		await user.click(screen.getByRole("button", { name: "Show details" }));

		const details = screen.getByText(/"before"/);
		expect(details).toHaveTextContent("Old name");
		expect(details).toHaveTextContent("New name");
		expect(
			screen.getByRole("button", { name: "Hide details" }),
		).toBeInTheDocument();
	});

	it("shows a not-authorized state for non-owners", () => {
		hooks.useAuditLogs.mockReturnValue({
			...queryStub(undefined),
			error: Object.assign(
				new Error("You do not have permission for this action"),
				{ data: { code: "FORBIDDEN" } },
			),
		});

		render(<AuditScreen />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("table")).toBeNull();
	});

	it("shows an empty state", () => {
		hooks.useAuditLogs.mockReturnValue(queryStub({ items: [], total: 0 }));

		render(<AuditScreen />);

		expect(screen.getByText("No audit entries found.")).toBeInTheDocument();
	});
});
