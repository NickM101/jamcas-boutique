import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MeasurementsAccount } from "./measurements-account";
import type { MeasurementSnapshot } from "./types";

const {
	useMyMeasurements,
	useCreateMeasurement,
	useUpdateMeasurement,
	useRemoveMeasurement,
	createMutate,
	updateMutate,
	removeMutate,
	refetch,
} = vi.hoisted(() => ({
	useMyMeasurements: vi.fn(),
	useCreateMeasurement: vi.fn(),
	useUpdateMeasurement: vi.fn(),
	useRemoveMeasurement: vi.fn(),
	createMutate: vi.fn(),
	updateMutate: vi.fn(),
	removeMutate: vi.fn(),
	refetch: vi.fn(),
}));

vi.mock("./use-measurements", () => ({
	useMyMeasurements,
	useCreateMeasurement,
	useUpdateMeasurement,
	useRemoveMeasurement,
}));

vi.mock("@/features/engagement/consent-card", () => ({
	EngagementConsentCard: () => <div>Personalisation and privacy</div>,
}));

const snapshot: MeasurementSnapshot = {
	id: "m1",
	customerProfileId: "c1",
	unit: "CM",
	bustCm: 91.5,
	waistCm: 74,
	hipsCm: null,
	heightCm: 165,
	inseamCm: null,
	shoulderCm: null,
	sleeveCm: null,
	notes: "Fitting at Chuka Main",
	recordedAt: "2026-12-10T09:00:00.000Z",
	createdAt: "2026-12-10T09:00:00.000Z",
};

const newerSnapshot: MeasurementSnapshot = {
	...snapshot,
	id: "m2",
	bustCm: 92,
	notes: null,
	recordedAt: "2026-12-14T09:00:00.000Z",
	createdAt: "2026-12-14T09:00:00.000Z",
};

describe("MeasurementsAccount", () => {
	beforeEach(() => {
		for (const mock of [
			useMyMeasurements,
			useCreateMeasurement,
			useUpdateMeasurement,
			useRemoveMeasurement,
			createMutate,
			updateMutate,
			removeMutate,
			refetch,
		]) {
			mock.mockReset();
		}

		useMyMeasurements.mockReturnValue({
			isPending: false,
			isError: false,
			data: [],
			refetch,
		});
		useCreateMeasurement.mockReturnValue({
			mutate: createMutate,
			isPending: false,
			error: null,
			reset: vi.fn(),
		});
		useUpdateMeasurement.mockReturnValue({
			mutate: updateMutate,
			isPending: false,
			error: null,
			reset: vi.fn(),
			variables: undefined,
		});
		useRemoveMeasurement.mockReturnValue({
			mutate: removeMutate,
			isPending: false,
			error: null,
			reset: vi.fn(),
			variables: undefined,
		});
	});

	it("requires at least one measurement before saving", async () => {
		const user = userEvent.setup();
		render(<MeasurementsAccount />);

		await user.click(screen.getByRole("button", { name: "Save measurements" }));

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Enter at least one measurement.",
		);
		expect(createMutate).not.toHaveBeenCalled();
	});

	it("validates the 20-300 cm range and the half-centimetre grid", async () => {
		const user = userEvent.setup();
		render(<MeasurementsAccount />);
		const bust = screen.getByLabelText(/Bust/);

		await user.type(bust, "10");
		await user.click(screen.getByRole("button", { name: "Save measurements" }));
		expect(
			screen.getByText("Must be between 20 and 300 cm."),
		).toBeInTheDocument();

		await user.clear(bust);
		await user.type(bust, "20.3");
		await user.click(screen.getByRole("button", { name: "Save measurements" }));
		expect(
			screen.getByText("Use whole or half centimetres."),
		).toBeInTheDocument();
		expect(createMutate).not.toHaveBeenCalled();
	});

	it("converts for display and always submits centimetres", async () => {
		const user = userEvent.setup();
		render(<MeasurementsAccount />);

		await user.type(screen.getByLabelText(/Bust/), "91.5");
		await user.click(screen.getByRole("button", { name: "Inches (in)" }));

		expect(screen.getByLabelText(/Bust/)).toHaveValue(36);

		await user.click(screen.getByRole("button", { name: "Save measurements" }));

		expect(createMutate).toHaveBeenCalledWith(
			expect.objectContaining({ bustCm: 91.5, unit: "IN" }),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("saves a snapshot and shows a success state", async () => {
		const user = userEvent.setup();
		createMutate.mockImplementation(
			(_input: unknown, options?: { onSuccess?: () => void }) =>
				options?.onSuccess?.(),
		);
		render(<MeasurementsAccount />);

		await user.type(screen.getByLabelText(/Waist/), "80");
		await user.click(screen.getByRole("button", { name: "Save measurements" }));

		expect(createMutate).toHaveBeenCalledWith(
			expect.objectContaining({ waistCm: 80 }),
			expect.anything(),
		);
		expect(screen.getByRole("status")).toHaveTextContent("Measurements saved.");
	});

	it("lists snapshots newest first with values and notes", () => {
		useMyMeasurements.mockReturnValue({
			isPending: false,
			isError: false,
			data: [newerSnapshot, snapshot],
			refetch,
		});

		render(<MeasurementsAccount />);

		const items = screen.getAllByRole("article");
		expect(items[0]).toHaveTextContent("14 Dec 2026");
		expect(items[0]).toHaveTextContent("Latest");
		expect(items[0]).toHaveTextContent("3 of 7 measurements");
		expect(items[1]).toHaveTextContent("10 Dec 2026");
		expect(screen.getByText("91.5 cm")).toBeInTheDocument();
		expect(screen.getByText("Fitting at Chuka Main")).toBeInTheDocument();
		expect(screen.getByText("Personalisation and privacy")).toBeInTheDocument();
	});

	it("shows the empty history state", () => {
		render(<MeasurementsAccount />);

		expect(screen.getByText("No measurements saved yet")).toBeInTheDocument();
		expect(
			screen.getByTestId("empty-illustration-measurements"),
		).toBeInTheDocument();
	});

	it("counts filled fields while the form is being completed", async () => {
		const user = userEvent.setup();
		render(<MeasurementsAccount />);

		await user.type(screen.getByLabelText(/Waist/), "80");

		expect(screen.getByText("1 of 7 fields filled")).toBeInTheDocument();
	});

	it("shows a history error with a retry", async () => {
		const user = userEvent.setup();
		useMyMeasurements.mockReturnValue({
			isPending: false,
			isError: true,
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<MeasurementsAccount />);

		expect(
			screen.getByRole("heading", {
				name: "Could not load your measurements",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("loads a snapshot into the form and updates it", async () => {
		const user = userEvent.setup();
		useMyMeasurements.mockReturnValue({
			isPending: false,
			isError: false,
			data: [snapshot],
			refetch,
		});
		render(<MeasurementsAccount />);

		await user.click(
			screen.getByRole("button", { name: /Edit measurements from/ }),
		);

		expect(
			screen.getByRole("heading", { name: "Edit snapshot" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/Bust/)).toHaveValue(91.5);

		await user.clear(screen.getByLabelText(/Waist/));
		await user.type(screen.getByLabelText(/Waist/), "80");
		await user.click(screen.getByRole("button", { name: "Save changes" }));

		expect(updateMutate).toHaveBeenCalledWith(
			expect.objectContaining({ id: "m1", bustCm: 91.5, waistCm: 80 }),
			expect.anything(),
		);
	});

	it("deletes a snapshot only after confirmation", async () => {
		const user = userEvent.setup();
		useMyMeasurements.mockReturnValue({
			isPending: false,
			isError: false,
			data: [snapshot],
			refetch,
		});
		render(<MeasurementsAccount />);

		await user.click(
			screen.getByRole("button", { name: /Delete measurements from/ }),
		);

		expect(
			screen.getByText("Delete this snapshot? This cannot be undone."),
		).toBeInTheDocument();
		expect(removeMutate).not.toHaveBeenCalled();

		await user.click(screen.getByRole("button", { name: "Confirm delete" }));

		expect(removeMutate).toHaveBeenCalledWith({ id: "m1" });
	});
});
