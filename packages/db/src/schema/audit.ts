import { defineRelationsPart } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { primaryId } from "./columns";

/**
 * Append-only administrative audit trail (A-009, FR-16).
 *
 * Entries are written in the same transaction as the mutation they describe.
 * A trigger rejects UPDATE and DELETE (see the append-only migration);
 * corrections are new rows. `entityId` is text because audited entities mix
 * UUID business ids and Better Auth text user ids. Never store credentials,
 * tokens or other secrets in `before`/`after`.
 */
export const auditLogs = pgTable(
	"audit_logs",
	{
		id: primaryId(),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		action: text("action").notNull(),
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id"),
		before: jsonb("before"),
		after: jsonb("after"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("audit_logs_entity_created_idx").on(
			table.entityType,
			table.entityId,
			table.createdAt,
		),
		index("audit_logs_actor_created_idx").on(
			table.actorUserId,
			table.createdAt,
		),
	],
);

export const auditRelations = defineRelationsPart({ auditLogs, user }, (r) => ({
	auditLogs: {
		actor: r.one.user({
			from: r.auditLogs.actorUserId,
			to: r.user.id,
		}),
	},
}));
