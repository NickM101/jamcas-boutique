export function isLowStock(row: {
	available: number;
	reorderLevel: number;
}): boolean {
	return row.available <= row.reorderLevel;
}
