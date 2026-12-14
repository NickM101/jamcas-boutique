import type { Session } from "@jamcas-boutique/auth";
import type { Database } from "@jamcas-boutique/db";

export type Context = {
	session: Session | null;
	db: Database;
};
