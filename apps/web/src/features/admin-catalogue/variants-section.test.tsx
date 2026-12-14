import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GarmentUnitView } from "@/features/units/types";

import { variantFixture } from "./test-fixtures";
import { VariantsSection } from "./variants-section";

const hooks = vi.hoisted(() => ({
	useCreateVariant: vi.fn(),
	useUpdateVariant: vi.fn(),
	useSetVariantActive: vi.fn(),
	useSetVariantTrackingMode: vi.fn(),
	useVariantUnits: vi.fn(),
	useReceiveUnits: vi.fn(),
	useDamageUnit: vi.fn(),
	useCatalogueBranches: vi.fn(),
	useCatalogueAccount: vi.fn(),
}));

vi.mock("./use-admin-catalogue", () => hooks);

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
		error: null as unknown,
		refetch: vi.fn(),
	};
}

const branches = [
	{ id: "b1", name: "Chuka Main" },
	{ id: "b2", name: "Chuka Lane" },
];

const unitFixture: GarmentUnitView = {
	id: "unit-1",
	variantId: "var-1",
	branchId: "b1",
	serial: "JCB-DRESS-M-BLK-000001",
	manufacturerCode: "MC-1",
	status: "IN_STOCK",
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

let setTrackingMode: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	setTrackingMode = mutationStub();
	hooks.useCreateVariant.mockReturnValue(mutationStub());
	hooks.useUpdateVariant.mockReturnValue(mutationStub());
	hooks.useSetVariantActive.mockReturnValue(mutationStub());
	hooks.useSetVariantTrackingMode.mockReturnValue(setTrackingMode);
	hooks.useVariantUnits.mockReturnValue(queryStub({ items: [], total: 0 }));
	hooks.useReceiveUnits.mockReturnValue(mutationStub());
	hooks.useDamageUnit.mockReturnValue(mutationStub());
	hooks.useCatalogueBranches.mockReturnValue(queryStub(branches));
	hooks.useCatalogueAccount.mockReturnValue(
		queryStub({
			roles: [{ role: "MANAGER", branchId: "b1", branchName: "Chuka Main" }],
		}),
	);
});

function renderSection(
	variants: React.ComponentProps<typeof VariantsSection>["variants"] = [
		variantFixture,
	],
) {
	return render(<VariantsSection productId="prod-1" variants={variants} />);
}

describe("VariantsSection tracking mode", () => {
	it("shows the tracking mode of every variant", () => {
		renderSection();

		expect(screen.getByText("Quantity tracked")).toBeInTheDocument();
	});

	it("hides the tracking toggle from INVENTORY staff", () => {
		hooks.useCatalogueAccount.mockReturnValue(
			queryStub({
				roles: [
					{ role: "INVENTORY", branchId: "b1", branchName: "Chuka Main" },
				],
			}),
		);
		renderSection();

		expect(
			screen.queryByRole("button", {
				name: `Switch ${variantFixture.sku} to serialized tracking`,
			}),
		).toBeNull();
	});

	it("confirms the guards before switching to serialized tracking", async () => {
		const user = userEvent.setup();
		renderSection();

		await user.click(
			screen.getByRole("button", {
				name: `Switch ${variantFixture.sku} to serialized tracking`,
			}),
		);

		const dialog = screen.getByRole("dialog", {
			name: "Switch to serialized tracking?",
		});
		expect(dialog).toHaveTextContent(/on-hand and reserved stock are zero/);
		expect(dialog).toHaveTextContent(/every existing unit is sold or damaged/);

		await user.click(screen.getByRole("button", { name: "Switch tracking" }));

		expect(setTrackingMode.mutate).toHaveBeenCalledWith(
			{ variantId: "var-1", mode: "SERIALIZED" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("explains the closed-units guard when switching back to quantity", async () => {
		const user = userEvent.setup();
		renderSection([{ ...variantFixture, trackingMode: "SERIALIZED" }]);

		await user.click(
			screen.getByRole("button", {
				name: `Switch ${variantFixture.sku} to quantity tracking`,
			}),
		);

		expect(
			screen.getByRole("dialog", { name: "Switch to quantity tracking?" }),
		).toHaveTextContent(/every unit is sold or damaged \(closed\)/);
	});

	it("shows a server guard error inside the confirmation", async () => {
		const user = userEvent.setup();
		setTrackingMode.error = Object.assign(
			new Error("Stock must be zero before switching to serialized tracking"),
			{ data: { code: "CONFLICT" } },
		);
		renderSection();

		await user.click(
			screen.getByRole("button", {
				name: `Switch ${variantFixture.sku} to serialized tracking`,
			}),
		);
		await user.click(screen.getByRole("button", { name: "Switch tracking" }));

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Stock must be zero before switching to serialized tracking",
		);
	});
});

describe("VariantsSection units panel", () => {
	it("lists the units of a serialized variant", () => {
		hooks.useVariantUnits.mockReturnValue(
			queryStub({ items: [unitFixture], total: 1 }),
		);
		renderSection([{ ...variantFixture, trackingMode: "SERIALIZED" }]);

		const panel = screen.getByRole("region", {
			name: `Units for ${variantFixture.sku}`,
		});
		expect(panel).toHaveTextContent("JCB-DRESS-M-BLK-000001");
		expect(panel).toHaveTextContent("MC-1");
		expect(panel).toHaveTextContent("Chuka Main");
		expect(panel).toHaveTextContent("In stock");
	});

	it("shows an empty state before the first unit is received", () => {
		renderSection([{ ...variantFixture, trackingMode: "SERIALIZED" }]);

		expect(screen.getByText(/No units received yet/)).toBeInTheDocument();
	});

	it("shows a unit list error with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		hooks.useVariantUnits.mockReturnValue({
			data: undefined,
			isPending: false,
			error: new Error("Database unavailable"),
			refetch,
		});
		renderSection([{ ...variantFixture, trackingMode: "SERIALIZED" }]);

		expect(screen.getByText(/Could not load units/)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});
});
