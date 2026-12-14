import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BookingForm } from "./booking-form";
import type { ReservationAvailability } from "./types";

const { availabilityQueryFn, createMutationFn } = vi.hoisted(() => ({
	availabilityQueryFn: vi.fn(),
	createMutationFn: vi.fn(),
}));

vi.mock("@/utils/trpc", () => ({
	useTRPC: () => ({
		reservations: {
			pathKey: () => ["reservations"],
			availability: {
				queryOptions: () => ({
					queryKey: ["reservations", "availability"],
					queryFn: availabilityQueryFn,
				}),
			},
			create: {
				mutationOptions: () => ({ mutationFn: createMutationFn }),
			},
		},
	}),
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

const availability: ReservationAvailability = {
	branchId: "b1",
	date: "2026-12-14",
	timezone: "Africa/Nairobi",
	capacity: 2,
	closed: false,
	slots: [
		{
			startAt: "2026-12-14T06:00:00.000Z",
			endAt: "2026-12-14T06:45:00.000Z",
			remaining: 2,
		},
	],
};

const now = new Date("2026-12-14T00:00:00.000Z");

function renderForm() {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(
		<QueryClientProvider client={queryClient}>
			<BookingForm
				branchId="b1"
				branchName="Chuka Main"
				variant={{
					id: "v1",
					sku: "JB-DR-001-S-EMR",
					size: "S",
					colour: "Emerald",
					available: 3,
				}}
				now={now}
			/>
		</QueryClientProvider>,
	);
}

async function selectSlot() {
	const user = userEvent.setup();
	const slot = await screen.findByRole("radio", { name: /09:00/ });
	await user.click(slot);
	return user;
}

describe("BookingForm", () => {
	beforeEach(() => {
		availabilityQueryFn.mockReset();
		createMutationFn.mockReset();
		availabilityQueryFn.mockResolvedValue(availability);
	});

	it("caps the quantity at the selected variant's availability", async () => {
		const user = userEvent.setup();
		renderForm();

		const quantity = screen.getByLabelText("Quantity");
		await user.clear(quantity);
		await user.type(quantity, "5");

		expect(quantity).toHaveValue(3);
	});

	it("requires a fitting time before submitting", async () => {
		const user = userEvent.setup();
		renderForm();

		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Choose an available fitting time.",
		);
		expect(createMutationFn).not.toHaveBeenCalled();
	});

	it("renders the confirmation with reference, branch, time and status", async () => {
		createMutationFn.mockResolvedValue({
			id: "r1",
			reference: "RSV-20261214-ABCD1234",
			status: "CONFIRMED",
			appointment: {
				startAt: "2026-12-14T06:00:00.000Z",
				endAt: "2026-12-14T06:45:00.000Z",
			},
		});
		renderForm();
		const user = await selectSlot();

		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(
			await screen.findByRole("heading", { name: "Fitting reserved" }),
		).toBeInTheDocument();
		expect(screen.getByText("RSV-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("Chuka Main")).toBeInTheDocument();
		expect(screen.getByText("Confirmed")).toBeInTheDocument();
		expect(screen.getByText(/09:00/)).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "View my reservations" }),
		).toHaveAttribute("href", "/account/reservations");
		expect(createMutationFn.mock.calls[0]?.[0]).toEqual({
			branchId: "b1",
			startAt: "2026-12-14T06:00:00.000Z",
			items: [{ variantId: "v1", quantity: 1 }],
		});
	});

	it("surfaces an API booking error", async () => {
		createMutationFn.mockRejectedValue(
			new Error("No fitting capacity is left for this slot"),
		);
		renderForm();
		const user = await selectSlot();

		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"No fitting capacity is left for this slot",
		);
	});
});
