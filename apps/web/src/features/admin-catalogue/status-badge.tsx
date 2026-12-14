/** Active/inactive state for catalogue rows. Inactive rows stay visible. */
export function StatusBadge({ active }: { active: boolean }) {
	return (
		<span
			className={`inline-flex items-center border px-2 py-0.5 text-xs font-medium ${
				active
					? "border-primary/40 bg-primary/10 text-foreground"
					: "border-border bg-muted text-muted-foreground"
			}`}
		>
			{active ? "Active" : "Inactive"}
		</span>
	);
}
