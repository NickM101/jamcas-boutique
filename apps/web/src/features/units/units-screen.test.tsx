import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { UnitsScreen } from "./units-screen";

const hooks = vi.hoisted(() => ({
	useUnitBranches: vi.fn(),
	useUnitAccount: vi.fn(),
	useStaffUnits: vi.fn(),
	useDamageUnit: vi.fn(),
}));

vi.mock("./use-units", () => hooks);

function mutationStub() {
	return {
		mutate: vi.fn(),
		error: null as unknown,
		isPending: false,
		reset: vi.fn(),
	};
}

function queryStub<T>(data: T) {
	return {
		data,
		isPending: false,
		isFetching: false,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

const branches = [
	{ id: "b1", name: "Chuka Main" },
	{ id: "b2", name: "Chuka Lane" },
];

const unit = {
	id: "unit-1",
	variantId: "var-1",
	branchId: "b1",
	serial: "JCB-DRESS-M-BLK-000001",
	manufacturerCode: "MC-1",
	status: "IN_STOCK" as const,
	receivedAt: "2026-12-10T09:00:00.000Z",
	soldAt: null,
	notes: null,
	createdAt: "2026-12-10T09:00:00.000Z",
	updatedAt: "2026-12-10T09:00:00.000Z",
	sku: "JCB-DRESS-M-BLK",
	size: "M",
	colour: "Black",
	product: { id: "prod-1", name: "Chuka Wrap Dress", styleNumber: "JC-DR-001" },
};

let damage: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	damage = mutationStub();
	hooks.useUnitBranches.mockReturnValue(queryStub(branches));
	hooks.useUnitAccount.mockReturnValue(
		queryStub({ roles: [{ role: "OWNER", branchId: null, branchName: null }] }),
	);
	hooks.useStaffUnits.mockReturnValue(queryStub({ items: [unit], total: 1 }));
	hooks.useDamageUnit.mockReturnValue(damage);
});

describe("UnitsScreen", () => {
	it("lists units with branch, serial, manufacturer code and status", () => {
		render(<UnitsScreen />);

		const table = screen.getByRole("table");
		expect(
			within(table).getByText("JCB-DRESS-M-BLK-000001"),
		).toBeInTheDocument();
		expect(within(table).getByText("MC-1")).toBeInTheDocument();
		expect(within(table).getByText("Chuka Main")).toBeInTheDocument();
		expect(within(table).getByText("In stock")).toBeInTheDocument();
		expect(within(table).getByText(/Chuka Wrap Dress/)).toBeInTheDocument();
	});

	it("passes the branch, status and applied search to the API hook", async () => {
		const user = userEvent.setup();
		render(<UnitsScreen />);

		await user.selectOptions(screen.getByLabelText("Status"), "DAMAGED");
		expect(hooks.useStaffUnits).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: "DAMAGED", offset: 0 }),
		);

		await user.type(
			screen.getByLabelText("Search serial, code or SKU"),
			"000001",
		);
		await user.click(screen.getByRole("button", { name: "Search" }));

		expect(hooks.useStaffUnits).toHaveBeenLastCalledWith(
			expect.objectContaining({ search: "000001", offset: 0 }),
		);
	});

	it("keeps the list read-only for INVENTORY staff", () => {
		hooks.useUnitAccount.mockReturnValue(
			queryStub({
				roles: [
					{ role: "INVENTORY", branchId: "b1", branchName: "Chuka Main" },
				],
			}),
		);
		render(<UnitsScreen />);

		expect(
			screen.queryByRole("button", {
				name: "Mark JCB-DRESS-M-BLK-000001 damaged",
			}),
		).toBeNull();
	});

	it("writes off an in-stock unit with a reason", async () => {
		const user = userEvent.setup();
		render(<UnitsScreen />);

		await user.click(
			screen.getByRole("button", {
				name: "Mark JCB-DRESS-M-BLK-000001 damaged",
			}),
		);
		await user.type(screen.getByLabelText("Reason"), "Torn seam");
		await user.click(screen.getByRole("button", { name: "Mark damaged" }));

		expect(damage.mutate).toHaveBeenCalledWith(
			{ unitId: "unit-1", reason: "Torn seam" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("paginates when more units exist", async () => {
		const user = userEvent.setup();
		hooks.useStaffUnits.mockReturnValue(
			queryStub({ items: [unit], total: 25 }),
		);
		render(<UnitsScreen />);

		await user.click(screen.getByRole("button", { name: "Next" }));

		expect(hooks.useStaffUnits).toHaveBeenLastCalledWith(
			expect.objectContaining({ offset: 20 }),
		);
	});

	it("shows a not-authorized state for a FORBIDDEN branch", () => {
		hooks.useStaffUnits.mockReturnValue({
			data: undefined,
			isPending: false,
			isFetching: false,
			error: Object.assign(new Error("You do not have permission"), {
				data: { code: "FORBIDDEN" },
			}),
			refetch: vi.fn(),
		});
		render(<UnitsScreen />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
	});
});
