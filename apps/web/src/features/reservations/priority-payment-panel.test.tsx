import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PriorityPaymentPanel } from "./priority-payment-panel";
import type { PriorityPaymentInstructions } from "./types";

const { useConfirmPriorityPayment, confirmMutate } = vi.hoisted(() => ({
	useConfirmPriorityPayment: vi.fn(),
	confirmMutate: vi.fn(),
}));

vi.mock("./use-reservations", () => ({
	useConfirmPriorityPayment,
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

const instructions: PriorityPaymentInstructions = {
	amountMinor: 20000,
	authorizationUrl: null,
	provider: "MOCK",
	providerReference: null,
	reference: "RSV-PRIORITY-1",
};

function renderPanel(overrides: Partial<PriorityPaymentInstructions> = {}) {
	render(
		<PriorityPaymentPanel
			instructions={{ ...instructions, ...overrides }}
			branchName="Chuka Main"
			appointmentStartAt="2026-12-14T06:00:00.000Z"
			timeZone="Africa/Nairobi"
		/>,
	);
}

beforeEach(() => {
	confirmMutate.mockReset();
	useConfirmPriorityPayment.mockReturnValue({
		mutate: confirmMutate,
		isPending: false,
		error: null,
		data: undefined,
	});
});

describe("PriorityPaymentPanel", () => {
	it("shows the reference and fee with a test-mode confirm button locally", async () => {
		const user = userEvent.setup();
		renderPanel();

		expect(
			screen.getByRole("heading", {
				name: "Priority fitting payment pending",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("RSV-PRIORITY-1")).toBeInTheDocument();
		expect(screen.getByText("KES 200")).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", { name: "Pay priority fee (test mode)" }),
		);

		expect(confirmMutate).toHaveBeenCalledWith({
			reference: "RSV-PRIORITY-1",
		});
	});

	it("links to the provider instead of the test button when a URL exists", () => {
		renderPanel({ authorizationUrl: "https://pay.example/checkout/RSV-1" });

		expect(screen.getByRole("link", { name: "Pay now" })).toHaveAttribute(
			"href",
			"https://pay.example/checkout/RSV-1",
		);
		expect(
			screen.queryByRole("button", { name: "Pay priority fee (test mode)" }),
		).toBeNull();
	});

	it("shows a confirmed payment as success", () => {
		useConfirmPriorityPayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			error: null,
			data: { outcome: "CONFIRMED" },
		});
		renderPanel();

		expect(
			screen.getByRole("heading", { name: "Priority fitting confirmed" }),
		).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent(
			"Priority fee received. Your fitting is confirmed.",
		);
		expect(
			screen.queryByRole("button", { name: "Pay priority fee (test mode)" }),
		).toBeNull();
	});

	it("treats an already confirmed payment as success", () => {
		useConfirmPriorityPayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			error: null,
			data: { outcome: "ALREADY_CONFIRMED" },
		});
		renderPanel();

		expect(screen.getByRole("status")).toHaveTextContent(
			"This priority fee was already confirmed.",
		);
	});

	it("keeps waiting when the provider payment is still pending", () => {
		useConfirmPriorityPayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			error: null,
			data: { outcome: "PENDING" },
		});
		renderPanel();

		expect(screen.getByRole("status")).toHaveTextContent(
			"provider has not cleared the payment yet",
		);
		expect(
			screen.getByRole("button", { name: "Pay priority fee (test mode)" }),
		).toBeInTheDocument();
	});

	it("explains a failed provider payment", () => {
		useConfirmPriorityPayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			error: null,
			data: { outcome: "FAILED" },
		});
		renderPanel();

		expect(screen.getByRole("alert")).toHaveTextContent(
			"The payment did not go through.",
		);
	});

	it("surfaces a confirmation error from the API", () => {
		useConfirmPriorityPayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			error: new Error("Payment reference does not match this reservation"),
			data: undefined,
		});
		renderPanel();

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Payment reference does not match this reservation",
		);
	});
});
