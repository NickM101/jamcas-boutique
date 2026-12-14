import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";

import type { DatabaseConfig } from "./config";
import { relations } from "./relations";

export function createDb(env: DatabaseConfig) {
	// Bun's native SQL client speaks the Postgres wire protocol, so the same
	// driver works for the local development cluster and Neon in production.
	const client = new SQL(env.DATABASE_URL);
	return drizzle({ client, relations });
}

export type Database = ReturnType<typeof createDb>;
