import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InventoryScreen } from "./inventory-screen";

const { inventoryQueryFn } = vi.hoisted(() => ({
	inventoryQueryFn: vi.fn(),
}));

vi.mock("@/utils/trpc", () => ({
	useTRPC: () => ({
		catalogue: {
			listBranches: {
				queryOptions: () => ({
					queryKey: ["catalogue", "listBranches"],
					queryFn: async () => [
						{ id: "b1", name: "Chuka Main" },
						{ id: "b2", name: "Chuka Lane" },
					],
				}),
			},
		},
		inventory: {
			pathKey: () => ["inventory"],
			listByBranch: {
				queryOptions: () => ({
					queryKey: ["inventory", "listByBranch"],
					queryFn: inventoryQueryFn,
				}),
			},
			adjust: {
				mutationOptions: () => ({
					mutationFn: async () => ({}),
				}),
			},
			receive: {
				mutationOptions: () => ({
					mutationFn: async () => ({}),
				}),
			},
		},
	}),
}));

function renderScreen() {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});

	return render(
		<QueryClientProvider client={queryClient}>
			<InventoryScreen />
		</QueryClientProvider>,
	);
}

describe("InventoryScreen", () => {
	it("shows a clear not-authorized state when the API returns FORBIDDEN", async () => {
		inventoryQueryFn.mockRejectedValue(
			Object.assign(new Error("You do not have permission for this branch"), {
				data: { code: "FORBIDDEN" },
			}),
		);

		renderScreen();

		expect(
			await screen.findByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
		expect(
			screen.getByText(/does not have a staff role for this branch/),
		).toBeInTheDocument();
	});

	it("renders the branch selector and inventory table for an authorized branch", async () => {
		inventoryQueryFn.mockResolvedValue([
			{
				inventoryId: "inv-1",
				variantId: "var-1",
				sku: "JCB-DRESS-M-BLK",
				productName: "Chuka Wrap Dress",
				styleNumber: "JC-100",
				size: "M",
				colour: "Black",
				quantityOnHand: 8,
				quantityReserved: 2,
				available: 6,
				reorderLevel: 3,
				updatedAt: "2026-12-14T09:30:00.000Z",
			},
		]);

		renderScreen();

		expect(await screen.findByText("JCB-DRESS-M-BLK")).toBeInTheDocument();
		expect(screen.getByLabelText("Branch")).toHaveValue("b1");
	});

	it("shows the API message for other failures and offers a retry", async () => {
		inventoryQueryFn.mockRejectedValue(
			Object.assign(new Error("Database unavailable"), {
				data: { code: "INTERNAL_SERVER_ERROR" },
			}),
		);

		renderScreen();

		expect(
			await screen.findByRole("heading", {
				name: "Could not load inventory",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Try again" }),
		).toBeInTheDocument();
	});
});
