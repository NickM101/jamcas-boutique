import { defineRelations } from "drizzle-orm";

import * as schema from "./schema";

export const relations = {
	...defineRelations(schema),
	...schema.branchRelations,
	...schema.catalogueRelations,
	...schema.inventoryRelations,
	...schema.authRelations,
};
