import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountReturns } from "./account-returns";
import { makeReturnDetail, makeReturnSummary } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useMyReturns: vi.fn(),
	useReturnDetail: vi.fn(),
	useCancelReturn: vi.fn(),
}));

vi.mock("./use-returns", () => hooks);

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
		isError: false,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

let cancelReturn: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	cancelReturn = mutationStub();
	hooks.useCancelReturn.mockReturnValue(cancelReturn);
	hooks.useReturnDetail.mockReturnValue(
		queryStub(makeReturnDetail({ status: "REQUESTED" })),
	);
});

describe("AccountReturns", () => {
	it("shows a loading state", () => {
		hooks.useMyReturns.mockReturnValue({ isPending: true });

		render(<AccountReturns />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		hooks.useMyReturns.mockReturnValue({
			isPending: false,
			isError: true,
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<AccountReturns />);

		expect(
			screen.getByRole("heading", { name: "Could not load your returns" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows the empty state", () => {
		hooks.useMyReturns.mockReturnValue(queryStub([]));

		render(<AccountReturns />);

		expect(screen.getByText("No returns yet")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "View my purchases" }),
		).toHaveAttribute("href", "/account/orders");
	});

	it("lists returns with reference, sale, status and refund total", () => {
		hooks.useMyReturns.mockReturnValue(
			queryStub([
				makeReturnSummary(),
				makeReturnSummary({
					id: "ret-2",
					reference: "RET-20261213-EFGH5678",
					status: "COMPLETED",
					itemQuantity: 1,
					refundTotalMinor: 850_000,
				}),
			]),
		);

		render(<AccountReturns />);

		expect(screen.getByText("RET-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("RET-20261213-EFGH5678")).toBeInTheDocument();
		expect(screen.getByText("Requested")).toBeInTheDocument();
		expect(screen.getByText("Completed")).toBeInTheDocument();
		expect(screen.getByText(/KES 17,000/)).toBeInTheDocument();
		expect(screen.getByText(/KES 8,500/)).toBeInTheDocument();
	});

	it("opens the detail dialog and cancels a requested return in two steps", async () => {
		const user = userEvent.setup();
		hooks.useMyReturns.mockReturnValue(queryStub([makeReturnSummary()]));
		cancelReturn.mutate.mockImplementation(
			(_input: unknown, options?: { onSuccess?: () => void }) =>
				options?.onSuccess?.(),
		);

		render(<AccountReturns />);
		await user.click(screen.getByRole("button", { name: "View details" }));

		expect(
			screen.getByRole("heading", { name: "Return RET-20261214-ABCD1234" }),
		).toBeInTheDocument();
		expect(screen.getByText("Chuka Wrap Dress")).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: "Status history" }),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Cancel return" }));
		expect(cancelReturn.mutate).not.toHaveBeenCalled();

		await user.click(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		);

		expect(cancelReturn.mutate).toHaveBeenCalledWith(
			{ returnId: "ret-1", reason: undefined },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
		expect(screen.getByText("Return cancelled.")).toBeInTheDocument();
	});

	it("keeps the return when the cancel confirmation is dismissed", async () => {
		const user = userEvent.setup();
		hooks.useMyReturns.mockReturnValue(queryStub([makeReturnSummary()]));

		render(<AccountReturns />);
		await user.click(screen.getByRole("button", { name: "View details" }));
		await user.click(screen.getByRole("button", { name: "Cancel return" }));
		await user.click(screen.getByRole("button", { name: "Keep return" }));

		expect(
			screen.queryByRole("button", { name: "Confirm cancellation" }),
		).not.toBeInTheDocument();
		expect(cancelReturn.mutate).not.toHaveBeenCalled();
	});
});
