import { Label } from "@jamcas-boutique/ui/components/label";

import type { BranchOption } from "./types";

type BranchSelectorProps = {
	branches: BranchOption[];
	value: string | null;
	onChange: (branchId: string) => void;
	disabled?: boolean;
	id?: string;
	label?: string;
};

export function BranchSelector({
	branches,
	value,
	onChange,
	disabled = false,
	id = "branch-selector",
	label = "Branch",
}: BranchSelectorProps) {
	return (
		<div className="space-y-2">
			<Label htmlFor={id} className="text-sm">
				{label}
			</Label>
			<select
				id={id}
				value={value ?? ""}
				onChange={(event) => onChange(event.target.value)}
				disabled={disabled || branches.length === 0}
				className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1 disabled:opacity-50"
			>
				{branches.length === 0 ? <option value="">No branches</option> : null}
				{branches.map((branch) => (
					<option key={branch.id} value={branch.id}>
						{branch.name}
					</option>
				))}
			</select>
		</div>
	);
}
