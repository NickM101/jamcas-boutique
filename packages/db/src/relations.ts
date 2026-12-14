import { defineRelations } from "drizzle-orm";

import * as schema from "./schema";

export const relations = {
	...defineRelations(schema),
	...schema.auditRelations,
	...schema.branchRelations,
	...schema.catalogueRelations,
	...schema.customerRelations,
	...schema.engagementRelations,
	...schema.inventoryRelations,
	...schema.loyaltyRelations,
	...schema.notificationRelations,
	...schema.reservationsRelations,
	...schema.returnsRelations,
	...schema.salesRelations,
	...schema.unitsRelations,
	...schema.authRelations,
};
