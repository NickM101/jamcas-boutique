/**
 * Domain errors raised by services. Services stay independent of tRPC; the
 * routers translate these into TRPCError codes at the boundary.
 */
export type ServiceErrorCode =
	"BAD_REQUEST" | "CONFLICT" | "FORBIDDEN" | "NOT_FOUND";

export class ServiceError extends Error {
	readonly code: ServiceErrorCode;

	constructor(code: ServiceErrorCode, message: string) {
		super(message);
		this.name = "ServiceError";
		this.code = code;
	}
}
