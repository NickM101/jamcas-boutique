import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BookingForm } from "./booking-form";
import type { ReservationAvailability } from "./types";

const { availabilityQueryFn, createMutationFn, confirmMutationFn } = vi.hoisted(
	() => ({
		availabilityQueryFn: vi.fn(),
		createMutationFn: vi.fn(),
		confirmMutationFn: vi.fn(),
	}),
);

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
			confirmPriorityPayment: {
				mutationOptions: () => ({ mutationFn: confirmMutationFn }),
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
	priorityFeeMinor: 0,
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
		confirmMutationFn.mockReset();
		availabilityQueryFn.mockResolvedValue(availability);
	});

	it("steps the quantity between one and the variant's availability", async () => {
		const user = userEvent.setup();
		renderForm();

		const decrease = screen.getByRole("button", {
			name: "Decrease quantity",
		});
		const increase = screen.getByRole("button", {
			name: "Increase quantity",
		});
		const quantity = screen.getByLabelText("Quantity");

		expect(screen.queryByRole("spinbutton")).toBeNull();
		expect(decrease).toBeDisabled();
		expect(quantity).toHaveTextContent("1");

		await user.click(increase);
		expect(quantity).toHaveTextContent("2");

		await user.click(increase);
		expect(quantity).toHaveTextContent("3");
		expect(increase).toBeDisabled();

		await user.click(decrease);
		expect(quantity).toHaveTextContent("2");
		expect(increase).toBeEnabled();
	});

	it("submits the stepped quantity", async () => {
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

		await user.click(screen.getByRole("button", { name: "Increase quantity" }));
		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(createMutationFn.mock.calls[0]?.[0]).toEqual({
			branchId: "b1",
			startAt: "2026-12-14T06:00:00.000Z",
			items: [{ variantId: "v1", quantity: 2 }],
		});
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
		expect(screen.queryByText("Chuka Main")).not.toBeInTheDocument();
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

	it("hides the priority option when the branch does not charge for it", async () => {
		renderForm();
		await screen.findByRole("radio", { name: /09:00/ });

		expect(
			screen.queryByRole("checkbox", { name: /Priority fitting/ }),
		).toBeNull();
	});

	it("offers priority fitting with its fee when the branch charges for it", async () => {
		availabilityQueryFn.mockResolvedValue({
			...availability,
			priorityFeeMinor: 20000,
		});
		renderForm();
		await screen.findByRole("radio", { name: /09:00/ });

		const checkbox = screen.getByRole("checkbox", {
			name: /Priority fitting/,
		});
		expect(checkbox).not.toBeChecked();
		expect(screen.getByText(/KES 200/)).toBeInTheDocument();
		expect(screen.getByText(/Guarantees a slot/)).toBeInTheDocument();
		expect(screen.getByText(/refunded if you cancel/i)).toBeInTheDocument();
	});

	it("submits priority when the customer opts in", async () => {
		availabilityQueryFn.mockResolvedValue({
			...availability,
			priorityFeeMinor: 20000,
		});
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

		await user.click(
			screen.getByRole("checkbox", { name: /Priority fitting/ }),
		);
		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(createMutationFn.mock.calls[0]?.[0]).toEqual({
			branchId: "b1",
			startAt: "2026-12-14T06:00:00.000Z",
			items: [{ variantId: "v1", quantity: 1 }],
			priority: true,
		});
	});

	it("shows the pending priority payment panel after booking", async () => {
		availabilityQueryFn.mockResolvedValue({
			...availability,
			priorityFeeMinor: 20000,
		});
		createMutationFn.mockResolvedValue({
			id: "r2",
			reference: "RSV-PRIORITY-1",
			status: "PENDING",
			appointment: {
				startAt: "2026-12-14T06:00:00.000Z",
				endAt: "2026-12-14T06:45:00.000Z",
			},
			priorityInstructions: {
				amountMinor: 20000,
				authorizationUrl: null,
				provider: "MOCK",
				providerReference: null,
				reference: "RSV-PRIORITY-1",
			},
		});
		renderForm();
		const user = await selectSlot();

		await user.click(
			screen.getByRole("checkbox", { name: /Priority fitting/ }),
		);
		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(
			await screen.findByRole("heading", {
				name: "Priority fitting payment pending",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("RSV-PRIORITY-1")).toBeInTheDocument();
		expect(screen.getByText("KES 200")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Pay priority fee (test mode)" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "View my reservations" }),
		).toHaveAttribute("href", "/account/reservations");
	});

	it("links to the provider when a payment authorization URL is returned", async () => {
		createMutationFn.mockResolvedValue({
			id: "r3",
			reference: "RSV-PRIORITY-2",
			status: "PENDING",
			appointment: {
				startAt: "2026-12-14T06:00:00.000Z",
				endAt: "2026-12-14T06:45:00.000Z",
			},
			priorityInstructions: {
				amountMinor: 20000,
				authorizationUrl: "https://pay.example/checkout/RSV-PRIORITY-2",
				provider: "PAYSTACK",
				providerReference: "PSK-1",
				reference: "RSV-PRIORITY-2",
			},
		});
		renderForm();
		const user = await selectSlot();

		await user.click(screen.getByRole("button", { name: "Reserve fitting" }));

		expect(
			await screen.findByRole("link", { name: "Pay now" }),
		).toHaveAttribute("href", "https://pay.example/checkout/RSV-PRIORITY-2");
		expect(
			screen.queryByRole("button", { name: "Pay priority fee (test mode)" }),
		).toBeNull();
	});
});
