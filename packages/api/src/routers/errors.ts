import { TRPCError } from "@trpc/server";

import { ServiceError, type ServiceErrorCode } from "../services/errors";

const TRPC_CODES: Record<
	ServiceErrorCode,
	"BAD_REQUEST" | "CONFLICT" | "FORBIDDEN" | "NOT_FOUND"
> = {
	BAD_REQUEST: "BAD_REQUEST",
	CONFLICT: "CONFLICT",
	FORBIDDEN: "FORBIDDEN",
	NOT_FOUND: "NOT_FOUND",
};

/** Translate a service error into its tRPC equivalent; rethrow anything else. */
export function mapServiceError(error: unknown): never {
	if (error instanceof ServiceError) {
		throw new TRPCError({
			code: TRPC_CODES[error.code],
			message: error.message,
			cause: error,
		});
	}
	throw error;
}

/** Run a service call and map its domain error to a TRPCError. */
export async function runService<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		return mapServiceError(error);
	}
}
