import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SalesScreen } from "./sales-screen";
import {
	makeLoyaltyCustomer,
	makeLoyaltyRule,
	makePartialSale,
	makeProduct,
	makeSale,
} from "./test-fixtures";
import type { SaleDetail } from "./types";

const hooks = vi.hoisted(() => ({
	useBranches: vi.fn(),
	usePosProducts: vi.fn(),
	useBranchCatalogue: vi.fn(),
	useReservationPrefill: vi.fn(),
	usePosSales: vi.fn(),
	useSaleDetail: vi.fn(),
	useCreatePosSale: vi.fn(),
	useAddPosPayment: vi.fn(),
	useCancelSale: vi.fn(),
	useLoyaltyLookup: vi.fn(),
	useLoyaltyRules: vi.fn(),
}));

vi.mock("./use-sales", () => hooks);

function mutationStub() {
	return {
		mutate: vi.fn(),
		mutateAsync: vi.fn(),
		reset: vi.fn(),
		error: null as unknown,
		isPending: false,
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

let createSale: ReturnType<typeof mutationStub>;
let addPayment: ReturnType<typeof mutationStub>;
let cancelSale: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	createSale = mutationStub();
	addPayment = mutationStub();
	cancelSale = mutationStub();

	hooks.useBranches.mockReturnValue(queryStub(branches));
	hooks.usePosProducts.mockReturnValue(queryStub([makeProduct()]));
	hooks.useBranchCatalogue.mockReturnValue(queryStub([makeProduct()]));
	hooks.useReservationPrefill.mockReturnValue(queryStub(undefined));
	hooks.usePosSales.mockReturnValue(queryStub([]));
	hooks.useSaleDetail.mockReturnValue(queryStub(undefined));
	hooks.useCreatePosSale.mockReturnValue(createSale);
	hooks.useAddPosPayment.mockReturnValue(addPayment);
	hooks.useCancelSale.mockReturnValue(cancelSale);
	hooks.useLoyaltyLookup.mockReturnValue(queryStub([]));
	hooks.useLoyaltyRules.mockReturnValue(queryStub(makeLoyaltyRule()));
});

async function addDress(user: ReturnType<typeof userEvent.setup>, times = 1) {
	await user.type(screen.getByLabelText("Search catalogue"), "wrap");
	for (let index = 0; index < times; index += 1) {
		await user.click(
			screen.getByRole("button", {
				name: "Add JCB-DRESS-M-BLK to sale",
			}),
		);
	}
}

function completeButton() {
	return screen.getByRole("button", { name: /Complete sale/ });
}

async function attachCustomer(
	user: ReturnType<typeof userEvent.setup>,
	customer = makeLoyaltyCustomer(),
) {
	hooks.useLoyaltyLookup.mockReturnValue(queryStub([customer]));
	await user.type(
		screen.getByLabelText("Customer phone"),
		customer.phone ?? "",
	);
	await user.click(screen.getByRole("button", { name: "Find customer" }));
	await user.click(
		screen.getByRole("button", {
			name: new RegExp(customer.fullName ?? "Unnamed customer"),
		}),
	);
}

describe("SalesScreen", () => {
	it("merges duplicate variants into one line with minor-unit totals", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await addDress(user, 2);

		expect(screen.getByLabelText("Quantity")).toHaveValue(2);
		expect(screen.getByTestId("line-total-JCB-DRESS-M-BLK")).toHaveTextContent(
			"KES 17,000",
		);
		expect(screen.getByTestId("cart-subtotal")).toHaveTextContent("KES 17,000");
		expect(screen.getByTestId("cart-total")).toHaveTextContent("KES 17,000");
	});

	it("disables out-of-stock variants and shows the available count", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await user.type(screen.getByLabelText("Search catalogue"), "wrap");

		expect(
			screen.getByRole("button", { name: "Add JCB-DRESS-S-RED to sale" }),
		).toBeDisabled();
		expect(screen.getByText("Out of stock at this branch")).toBeInTheDocument();
		expect(screen.getByText("3 available")).toBeInTheDocument();
	});

	it("removes a line from the sale", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await addDress(user);
		await user.click(
			screen.getByRole("button", {
				name: "Remove JCB-DRESS-M-BLK from sale",
			}),
		);

		expect(screen.getByText("No items in the sale")).toBeInTheDocument();
	});

	it("splits payments across rows and shows the balance", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await addDress(user, 2);

		await user.type(screen.getByLabelText("Payment amount 1"), "10000");
		await user.click(screen.getByRole("button", { name: "Add payment" }));
		await user.type(screen.getByLabelText("Payment amount 2"), "5000");

		expect(screen.getByTestId("payments-paid")).toHaveTextContent("KES 15,000");
		expect(screen.getByTestId("payments-balance")).toHaveTextContent(
			"KES 2,000",
		);
		expect(completeButton()).toBeEnabled();
	});

	it("fills the exact outstanding amount", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await addDress(user, 2);
		await user.type(screen.getByLabelText("Payment amount 1"), "10000");
		await user.click(screen.getByRole("button", { name: "Exact amount" }));

		expect(screen.getByLabelText("Payment amount 2")).toHaveValue("7000");
		expect(screen.getByTestId("payments-balance")).toHaveTextContent("KES 0");
	});

	it("blocks overpayment before calling the API", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await addDress(user, 2);
		await user.type(screen.getByLabelText("Payment amount 1"), "20000");

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Payments exceed the sale total by KES 3,000.",
		);
		expect(completeButton()).toBeDisabled();
	});

	it("requires a reason when a discount is applied", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await addDress(user, 2);
		await user.type(screen.getByLabelText("Order discount (KES)"), "1000");

		expect(screen.getByRole("alert")).toHaveTextContent(
			"A reason is required for a discount.",
		);
		expect(completeButton()).toBeDisabled();

		await user.type(
			screen.getByLabelText(/Discount reason/),
			"Loyalty discount",
		);

		expect(screen.queryByRole("alert")).toBeNull();
		expect(screen.getByTestId("cart-total")).toHaveTextContent("KES 16,000");
		expect(completeButton()).toBeEnabled();
	});

	it("creates the sale with one idempotency key and shows the receipt", async () => {
		const user = userEvent.setup();
		createSale.mutate.mockImplementation(
			(
				_input: unknown,
				options?: { onSuccess?: (sale: SaleDetail) => void },
			) => {
				options?.onSuccess?.(makeSale());
			},
		);
		render(<SalesScreen />);

		await addDress(user, 2);
		await user.type(screen.getByLabelText("Payment amount 1"), "17000");
		await user.click(completeButton());

		expect(createSale.mutate).toHaveBeenCalledTimes(1);
		const [input] = createSale.mutate.mock.calls[0] as [
			Record<string, unknown>,
		];
		expect(input).toMatchObject({
			branchId: "b1",
			items: [{ variantId: "var-1", quantity: 2 }],
			payments: [{ method: "CASH", amountMinor: 1_700_000 }],
			idempotencyKey: expect.any(String),
		});

		expect(
			await screen.findByRole("heading", {
				name: "Receipt SALE-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(screen.getByText(/Sale complete/)).toBeInTheDocument();

		// The cart is reset and the next sale gets a fresh idempotency key.
		await addDress(user);
		await user.click(completeButton());
		const [secondInput] = createSale.mutate.mock.calls[1] as [
			{ idempotencyKey: string },
		];
		expect(secondInput.idempotencyKey).not.toBe(input.idempotencyKey);
	});

	it("keeps the idempotency key stable when a sale attempt fails", async () => {
		const user = userEvent.setup();
		createSale.mutate.mockImplementation(() => {});
		render(<SalesScreen />);

		await addDress(user);
		await user.click(completeButton());
		await user.click(completeButton());

		const calls = createSale.mutate.mock.calls as Array<
			[{ idempotencyKey: string }]
		>;
		expect(calls[0]?.[0].idempotencyKey).toBe(calls[1]?.[0].idempotencyKey);
	});

	it("offers payment and cancellation actions on a partially paid receipt", async () => {
		const user = userEvent.setup();
		createSale.mutate.mockImplementation(
			(
				_input: unknown,
				options?: { onSuccess?: (sale: SaleDetail) => void },
			) => {
				options?.onSuccess?.(makePartialSale());
			},
		);
		render(<SalesScreen />);

		await addDress(user, 2);
		await user.click(completeButton());

		const receipt = screen
			.getByRole("heading", {
				name: "Receipt SALE-20261214-ABCD1234",
			})
			.closest("section");
		expect(receipt).toBeTruthy();
		expect(receipt).toHaveTextContent("Balance due");
		expect(
			within(receipt as HTMLElement).getByRole("heading", {
				name: "Record payment",
			}),
		).toBeInTheDocument();

		await user.type(screen.getByLabelText("Payment amount to record"), "12000");
		await user.click(screen.getByRole("button", { name: "Record payment" }));

		expect(addPayment.mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				saleId: "sale-1",
				method: "CASH",
				amountMinor: 1_200_000,
				idempotencyKey: expect.any(String),
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);

		await user.click(screen.getByRole("button", { name: "Cancel sale" }));
		await user.type(screen.getByLabelText("Reason (optional)"), "Changed mind");
		await user.click(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		);

		expect(cancelSale.mutate).toHaveBeenCalledWith(
			{ saleId: "sale-1", reason: "Changed mind" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("prefills a reservation and converts it with the sale", async () => {
		const user = userEvent.setup();
		hooks.useReservationPrefill.mockReturnValue(
			queryStub({
				id: "rsv-1",
				reference: "RSV-20261214-ABCD1234",
				status: "CONFIRMED",
				branch: { id: "b1", name: "Chuka Main" },
				customerProfile: {
					id: "cp-1",
					userId: "user-1",
					fullName: "Wanjiku Kamau",
					phone: "+254700000001",
				},
				items: [
					{
						id: "ri-1",
						variantId: "var-1",
						quantity: 2,
						status: "ALLOCATED",
						sku: "JCB-DRESS-M-BLK",
						size: "M",
						colour: "Black",
						productName: "Chuka Wrap Dress",
					},
				],
			}),
		);
		createSale.mutate.mockImplementation(() => {});

		render(<SalesScreen reservationId="rsv-1" />);

		expect(
			await screen.findByText("Reservation RSV-20261214-ABCD1234"),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Quantity")).toHaveValue(2);
		expect(screen.getByText(/items added to the sale/)).toBeInTheDocument();

		await user.click(completeButton());

		const [input] = createSale.mutate.mock.calls[0] as [
			{ reservationId?: string },
		];
		expect(input.reservationId).toBe("rsv-1");
	});

	it("filters recent sales by status", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await user.selectOptions(
			screen.getByLabelText("Status filter"),
			"COMPLETED",
		);

		expect(hooks.usePosSales).toHaveBeenLastCalledWith("b1", "COMPLETED");
	});

	it("opens a recent sale detail dialog", async () => {
		const user = userEvent.setup();
		hooks.usePosSales.mockReturnValue(queryStub([makeSale()]));
		hooks.useSaleDetail.mockReturnValue(queryStub(makeSale()));
		render(<SalesScreen />);

		await user.click(
			screen.getByRole("button", {
				name: "View sale SALE-20261214-ABCD1234",
			}),
		);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(
			screen.getByRole("heading", {
				name: "Sale SALE-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Status history")).toBeInTheDocument();
		expect(screen.getByText("Cash · succeeded")).toBeInTheDocument();
		expect(screen.getByText("POS payment recorded")).toBeInTheDocument();
	});

	it("shows a not-authorized state for customers", () => {
		hooks.usePosSales.mockReturnValue({
			...queryStub(undefined),
			error: Object.assign(
				new Error("You do not have permission for this action"),
				{ data: { code: "FORBIDDEN" } },
			),
		});

		render(<SalesScreen />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
		expect(screen.queryByRole("button", { name: /Complete sale/ })).toBeNull();
	});

	it("shows a retry for recent-sales failures", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		hooks.usePosSales.mockReturnValue({
			...queryStub(undefined),
			error: Object.assign(new Error("Database unavailable"), {
				data: { code: "INTERNAL_SERVER_ERROR" },
			}),
			refetch,
		});

		render(<SalesScreen />);

		expect(
			screen.getByRole("heading", { name: "Could not load recent sales" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("surfaces sale-creation errors from the API", async () => {
		const user = userEvent.setup();
		hooks.useCreatePosSale.mockReturnValue({
			...createSale,
			error: Object.assign(
				new Error("Insufficient available stock for variant JCB-DRESS-M-BLK"),
				{ data: { code: "CONFLICT" } },
			),
		});
		render(<SalesScreen />);

		await addDress(user);

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Insufficient available stock for variant JCB-DRESS-M-BLK",
		);
	});

	it("looks up a customer by phone, attaches and removes them", async () => {
		const user = userEvent.setup();
		const customer = makeLoyaltyCustomer();
		render(<SalesScreen />);

		hooks.useLoyaltyLookup.mockReturnValue(queryStub([customer]));
		await user.type(
			screen.getByLabelText("Customer phone"),
			customer.phone ?? "",
		);
		await user.click(screen.getByRole("button", { name: "Find customer" }));

		expect(hooks.useLoyaltyLookup).toHaveBeenLastCalledWith(customer.phone);

		await user.click(screen.getByRole("button", { name: /Wanjiku Kamau/ }));

		expect(screen.getByText("Wanjiku Kamau")).toBeInTheDocument();
		expect(screen.getByText(/500 points/)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Remove" }));

		expect(screen.getByLabelText("Customer phone")).toBeInTheDocument();
	});

	it("reports when a phone lookup finds no customer", async () => {
		const user = userEvent.setup();
		render(<SalesScreen />);

		await user.type(screen.getByLabelText("Customer phone"), "0700000009");
		await user.click(screen.getByRole("button", { name: "Find customer" }));

		expect(
			screen.getByText("No customer found with that phone number."),
		).toBeInTheDocument();
	});

	it("redeems points and sends the customer id with the sale", async () => {
		const user = userEvent.setup();
		const customer = makeLoyaltyCustomer({ pointsBalance: 500 });
		createSale.mutate.mockImplementation(
			(
				_input: unknown,
				options?: { onSuccess?: (sale: SaleDetail) => void },
			) => {
				options?.onSuccess?.(makeSale());
			},
		);
		render(<SalesScreen />);

		await addDress(user, 2);
		await attachCustomer(user, customer);
		await user.type(screen.getByLabelText("Points to redeem"), "200");

		expect(screen.getByText(/worth KES 200/)).toBeInTheDocument();

		await user.type(screen.getByLabelText("Payment amount 1"), "15000");
		await user.click(completeButton());

		expect(createSale.mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				customerProfileId: "cp-1",
				loyaltyPoints: 200,
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("caps redemption at the sale limit and enforces the minimum", async () => {
		const user = userEvent.setup();
		const customer = makeLoyaltyCustomer({ pointsBalance: 20_000 });
		render(<SalesScreen />);

		await addDress(user, 2);
		await attachCustomer(user, customer);

		const points = screen.getByLabelText("Points to redeem");
		await user.type(points, "9000");

		expect(
			screen.getByText("At most 8,500 points can be redeemed on this sale."),
		).toBeInTheDocument();
		expect(completeButton()).toBeDisabled();

		await user.clear(points);
		await user.type(points, "50");

		expect(screen.getByText("Redeem at least 100 points.")).toBeInTheDocument();
		expect(completeButton()).toBeDisabled();
	});

	it("labels a loyalty payment on the receipt", async () => {
		const user = userEvent.setup();
		createSale.mutate.mockImplementation(
			(
				_input: unknown,
				options?: { onSuccess?: (sale: SaleDetail) => void },
			) => {
				options?.onSuccess?.(
					makeSale({
						payments: [
							{
								id: "pay-loyalty",
								method: "LOYALTY",
								status: "SUCCEEDED",
								amountMinor: 20_000,
								provider: "LOYALTY",
								providerReference: null,
								paidAt: "2026-12-14T09:00:00.000Z",
								createdAt: "2026-12-14T09:00:00.000Z",
							},
						],
					}),
				);
			},
		);
		render(<SalesScreen />);

		await addDress(user);
		await user.click(completeButton());

		expect(
			await screen.findByText(/Loyalty points · succeeded/),
		).toBeInTheDocument();
	});
});
