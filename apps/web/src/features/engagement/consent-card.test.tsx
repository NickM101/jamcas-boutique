import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EngagementConsentCard } from "./consent-card";

const { useEngagementConsent, useSetEngagementConsent, mutate, refetch } =
	vi.hoisted(() => ({
		useEngagementConsent: vi.fn(),
		useSetEngagementConsent: vi.fn(),
		mutate: vi.fn(),
		refetch: vi.fn(),
	}));

vi.mock("./use-engagement", () => ({
	useEngagementConsent,
	useSetEngagementConsent,
}));

describe("EngagementConsentCard", () => {
	beforeEach(() => {
		useEngagementConsent.mockReset();
		useSetEngagementConsent.mockReset();
		mutate.mockReset();
		refetch.mockReset();

		useEngagementConsent.mockReturnValue({
			isPending: false,
			isError: false,
			data: { optOut: false },
			refetch,
		});
		useSetEngagementConsent.mockReturnValue({
			mutate,
			isPending: false,
			error: null,
		});
	});

	it("shows a loading state", () => {
		useEngagementConsent.mockReturnValue({ isPending: true });

		render(<EngagementConsentCard />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		useEngagementConsent.mockReturnValue({
			isPending: false,
			isError: true,
			error: new Error("Privacy settings unavailable"),
			refetch,
		});

		render(<EngagementConsentCard />);

		expect(
			screen.getByRole("heading", {
				name: "Could not load privacy settings",
			}),
		).toBeInTheDocument();
		expect(
			screen.getByText("Privacy settings unavailable"),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("explains what is and is not recorded", () => {
		render(<EngagementConsentCard />);

		expect(
			screen.getByText(
				/product, occasion and category views, and search terms/,
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(/never track you anonymously and never share/),
		).toBeInTheDocument();
	});

	it("asks before turning tracking off and deleting history", async () => {
		const user = userEvent.setup();
		render(<EngagementConsentCard />);

		await user.click(screen.getByRole("checkbox"));

		expect(
			screen.getByText(/will delete your recorded browsing history/),
		).toBeInTheDocument();
		expect(mutate).not.toHaveBeenCalled();

		await user.click(
			screen.getByRole("button", { name: "Turn off and delete history" }),
		);

		expect(mutate).toHaveBeenCalledWith(
			{ optOut: true },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("keeps tracking when the opt-out is cancelled", async () => {
		const user = userEvent.setup();
		render(<EngagementConsentCard />);

		await user.click(screen.getByRole("checkbox"));
		await user.click(screen.getByRole("button", { name: "Keep tracking" }));

		expect(
			screen.queryByText(/will delete your recorded browsing history/),
		).not.toBeInTheDocument();
		expect(mutate).not.toHaveBeenCalled();
	});

	it("turns tracking back on immediately", async () => {
		const user = userEvent.setup();
		useEngagementConsent.mockReturnValue({
			isPending: false,
			isError: false,
			data: { optOut: true },
			refetch,
		});

		render(<EngagementConsentCard />);

		expect(
			screen.getByText("Tracking is off. No browsing events are recorded."),
		).toBeInTheDocument();

		await user.click(screen.getByRole("checkbox"));

		expect(mutate).toHaveBeenCalledWith({ optOut: false });
	});
});
