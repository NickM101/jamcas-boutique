import Link from "next/link";

const TABS = [
	{
		key: "catalogue",
		href: "/staff/admin/catalogue",
		label: "Catalogue",
	},
	{
		key: "taxonomy",
		href: "/staff/admin/taxonomy",
		label: "Categories & occasions",
	},
] as const;

export type AdminTabKey = (typeof TABS)[number]["key"];

/** Link-based tabs shared by the catalogue and taxonomy screens. */
export function AdminTabs({ current }: { current: AdminTabKey }) {
	return (
		<nav aria-label="Catalogue administration">
			<ul className="border-b">
				{TABS.map((tab) => {
					const selected = tab.key === current;
					return (
						<li key={tab.key} className="inline-block">
							<Link
								href={tab.href}
								aria-current={selected ? "page" : undefined}
								className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
									selected
										? "border-primary text-foreground"
										: "text-muted-foreground hover:text-foreground border-transparent"
								}`}
							>
								{tab.label}
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}
