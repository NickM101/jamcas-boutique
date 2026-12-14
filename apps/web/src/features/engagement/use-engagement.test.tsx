import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	type EngagementEvent,
	useTrackEngagementEvent,
} from "./use-engagement";

const { useSession, recordMutationFn } = vi.hoisted(() => ({
	useSession: vi.fn(),
	recordMutationFn: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession },
}));

vi.mock("@/utils/trpc", () => ({
	useTRPC: () => ({
		engagement: {
			record: { mutationOptions: () => ({ mutationFn: recordMutationFn }) },
		},
	}),
}));

function Harness({ event }: { event: EngagementEvent | null }) {
	useTrackEngagementEvent(event);
	return null;
}

function renderHarness(event: EngagementEvent | null) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	function tree(next: EngagementEvent | null): ReactNode {
		return (
			<QueryClientProvider client={queryClient}>
				<Harness event={next} />
			</QueryClientProvider>
		);
	}

	const view = render(tree(event));

	return {
		...view,
		rerenderEvent(next: EngagementEvent | null) {
			view.rerender(tree(next));
		},
	};
}

/** Let react-query's async mutation pipeline run before asserting. */
function flushMutations() {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("useTrackEngagementEvent", () => {
	beforeEach(() => {
		useSession.mockReset();
		recordMutationFn.mockReset();
		recordMutationFn.mockResolvedValue({ recorded: true });
		useSession.mockReturnValue({ data: { user: { id: "u1" } } });
	});

	it("never records for guests", async () => {
		useSession.mockReturnValue({ data: null });

		renderHarness({ eventType: "PRODUCT_VIEW", productId: "p1" });
		await flushMutations();

		expect(recordMutationFn).not.toHaveBeenCalled();
	});

	it("records once per entity across re-renders", async () => {
		const view = renderHarness({
			eventType: "PRODUCT_VIEW",
			productId: "p1",
		});

		await waitFor(() => expect(recordMutationFn).toHaveBeenCalledTimes(1));

		view.rerenderEvent({ eventType: "PRODUCT_VIEW", productId: "p1" });
		view.rerenderEvent({ eventType: "PRODUCT_VIEW", productId: "p1" });
		await flushMutations();

		expect(recordMutationFn).toHaveBeenCalledTimes(1);
	});

	it("records again when the entity changes", async () => {
		const view = renderHarness({
			eventType: "PRODUCT_VIEW",
			productId: "p1",
		});

		await waitFor(() => expect(recordMutationFn).toHaveBeenCalledTimes(1));

		view.rerenderEvent({ eventType: "PRODUCT_VIEW", productId: "p2" });

		await waitFor(() => expect(recordMutationFn).toHaveBeenCalledTimes(2));
		expect(recordMutationFn.mock.calls.at(-1)?.[0]).toEqual(
			expect.objectContaining({ productId: "p2" }),
		);
	});

	it("dedupes equivalent search terms", async () => {
		const view = renderHarness({
			eventType: "PRODUCT_SEARCH",
			searchTerm: "Aurora",
		});

		await waitFor(() => expect(recordMutationFn).toHaveBeenCalledTimes(1));

		view.rerenderEvent({
			eventType: "PRODUCT_SEARCH",
			searchTerm: "  aurora ",
		});
		await flushMutations();

		expect(recordMutationFn).toHaveBeenCalledTimes(1);
	});

	it("swallows recording errors", async () => {
		recordMutationFn.mockRejectedValue(new Error("offline"));

		renderHarness({ eventType: "PRODUCT_SEARCH", searchTerm: "aurora" });

		await waitFor(() => expect(recordMutationFn).toHaveBeenCalledTimes(1));
		await flushMutations();
		// No error surfaces and no unhandled rejection escapes the hook.
	});
});
