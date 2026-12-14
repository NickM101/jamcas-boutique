import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mutationStub, ownerAccount, queryStub } from "./test-helpers";
import { UsersScreen } from "./users-screen";

const hooks = vi.hoisted(() => ({
	useAdminAccount: vi.fn(),
	useAdminBranches: vi.fn(),
	useAdminUsers: vi.fn(),
	useAssignRole: vi.fn(),
	useRemoveRole: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

const branches = [
	{ id: "b1", name: "Chuka Main" },
	{ id: "b2", name: "Chuka Lane" },
];

const users = {
	items: [
		{
			id: "u1",
			name: "Amina Wanjiku",
			email: "amina@example.test",
			createdAt: "2026-01-01T00:00:00.000Z",
			roles: [
				{
					id: "ur1",
					userId: "u1",
					role: "OWNER",
					branchId: null,
					branchName: null,
				},
				{
					id: "ur2",
					userId: "u1",
					role: "SALES",
					branchId: "b1",
					branchName: "Chuka Main",
				},
			],
		},
	],
	total: 1,
};

let assignRole: ReturnType<typeof mutationStub>;
let removeRole: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	assignRole = mutationStub();
	removeRole = mutationStub();

	hooks.useAdminAccount.mockReturnValue(queryStub(ownerAccount()));
	hooks.useAdminBranches.mockReturnValue(queryStub(branches));
	hooks.useAdminUsers.mockReturnValue(queryStub(users));
	hooks.useAssignRole.mockReturnValue(assignRole);
	hooks.useRemoveRole.mockReturnValue(removeRole);
});

describe("UsersScreen", () => {
	it("shows role badges with their branch scope", () => {
		render(<UsersScreen />);

		expect(screen.getByText("Amina Wanjiku")).toBeInTheDocument();
		expect(screen.getByText("OWNER · All branches")).toBeInTheDocument();
		expect(screen.getByText("SALES · Chuka Main")).toBeInTheDocument();
	});

	it("assigns a branch-scoped role", async () => {
		const user = userEvent.setup();
		render(<UsersScreen />);

		await user.click(screen.getByRole("button", { name: "Assign role" }));
		const dialog = screen.getByRole("dialog", {
			name: "Assign role to Amina Wanjiku",
		});

		await user.selectOptions(within(dialog).getByLabelText("Role"), "MANAGER");
		await user.selectOptions(within(dialog).getByLabelText("Branch"), "b1");
		await user.click(
			within(dialog).getByRole("button", { name: "Assign role" }),
		);

		expect(assignRole.mutate).toHaveBeenCalledWith(
			{ userId: "u1", role: "MANAGER", branchId: "b1" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("only allows a null branch for the OWNER role", async () => {
		const user = userEvent.setup();
		render(<UsersScreen />);

		await user.click(screen.getByRole("button", { name: "Assign role" }));
		const dialog = screen.getByRole("dialog", {
			name: "Assign role to Amina Wanjiku",
		});

		await user.selectOptions(within(dialog).getByLabelText("Branch"), "");

		expect(
			within(dialog).getByText("Choose a branch for this role."),
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "Assign role" }),
		).toBeDisabled();

		await user.selectOptions(within(dialog).getByLabelText("Role"), "OWNER");

		expect(
			within(dialog).queryByText("Choose a branch for this role."),
		).toBeNull();
		expect(
			within(dialog).getByRole("button", { name: "Assign role" }),
		).toBeEnabled();
	});

	it("removes a role and surfaces the last-owner error", async () => {
		const user = userEvent.setup();
		removeRole.error = Object.assign(
			new Error("Cannot remove the last OWNER assignment"),
			{ data: { code: "CONFLICT" } },
		);
		render(<UsersScreen />);

		await user.click(
			screen.getByRole("button", {
				name: "Remove OWNER role from Amina Wanjiku",
			}),
		);

		expect(removeRole.mutate).toHaveBeenCalledWith({ userRoleId: "ur1" });
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Cannot remove the last OWNER assignment",
		);
	});

	it("filters the list by search", async () => {
		const user = userEvent.setup();
		render(<UsersScreen />);

		await user.type(screen.getByLabelText("Search users"), "amina");
		await user.click(screen.getByRole("button", { name: "Search" }));

		expect(hooks.useAdminUsers).toHaveBeenLastCalledWith({
			search: "amina",
			limit: 20,
			offset: 0,
		});
	});
});
