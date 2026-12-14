import type { Database } from "@jamcas-boutique/db";
import { auditLogs } from "@jamcas-boutique/db/schema/audit";
import { and, count, desc, eq, type SQL } from "drizzle-orm";

import { auditValue, type Transaction } from "./shared";

export type AuditEntry = {
	actorUserId: string | null;
	action: string;
	entityType: string;
	entityId?: string | null;
	before?: unknown;
	after?: unknown;
};

/**
 * Write an audit row in the caller's transaction (A-009). The entry commits or
 * rolls back with the mutation it describes. Callers must pass only
 * non-sensitive fields: never passwords, tokens or credentials.
 */
export async function recordAudit(tx: Transaction, entry: AuditEntry) {
	await tx.insert(auditLogs).values({
		actorUserId: entry.actorUserId,
		action: entry.action,
		entityType: entry.entityType,
		entityId: entry.entityId ?? null,
		before: auditValue(entry.before),
		after: auditValue(entry.after),
	});
}

export type ListAuditInput = {
	limit: number;
	offset: number;
	entityType?: string;
};

/** OWNER-only audit trail read, newest first. */
export async function listAuditLogs(db: Database, input: ListAuditInput) {
	const conditions: SQL[] = [];
	if (input.entityType) {
		conditions.push(eq(auditLogs.entityType, input.entityType));
	}
	const where = conditions.length ? and(...conditions) : undefined;

	const [items, total] = await Promise.all([
		db
			.select()
			.from(auditLogs)
			.where(where)
			.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
			.limit(input.limit)
			.offset(input.offset),
		db.select({ value: count() }).from(auditLogs).where(where),
	]);

	return { items, total: total[0]?.value ?? 0 };
}
