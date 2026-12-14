const SIZE_GUIDE_ROWS = [
	{ size: "S", bust: "82–86", waist: "64–68", hip: "90–94" },
	{ size: "M", bust: "87–91", waist: "69–73", hip: "95–99" },
	{ size: "L", bust: "92–97", waist: "74–79", hip: "100–105" },
	{ size: "XL", bust: "98–103", waist: "80–85", hip: "106–111" },
];

/** Static fit guidance; no customer measurements are collected on this page. */
export function SizeGuide() {
	return (
		<section
			aria-labelledby="size-guide-heading"
			className="space-y-3 border-t pt-6"
		>
			<h2 id="size-guide-heading" className="text-lg font-semibold">
				Fit & measurement guide
			</h2>
			<p className="text-muted-foreground text-sm">
				Measurements are body measurements in centimetres. If you are between
				sizes, choose the larger size for a relaxed fit.
			</p>
			<div className="overflow-x-auto">
				<table className="w-full min-w-80 border-collapse text-sm">
					<caption className="sr-only">
						Size guide with bust, waist and hip measurements in centimetres
					</caption>
					<thead>
						<tr className="border-b text-left">
							<th scope="col" className="p-2">
								Size
							</th>
							<th scope="col" className="p-2">
								Bust
							</th>
							<th scope="col" className="p-2">
								Waist
							</th>
							<th scope="col" className="p-2">
								Hip
							</th>
						</tr>
					</thead>
					<tbody>
						{SIZE_GUIDE_ROWS.map((row) => (
							<tr key={row.size} className="border-b last:border-0">
								<th scope="row" className="p-2 font-medium">
									{row.size}
								</th>
								<td className="p-2">{row.bust}</td>
								<td className="p-2">{row.waist}</td>
								<td className="p-2">{row.hip}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<p className="text-muted-foreground text-xs">
				Accessories are one size. For help choosing a size, call either branch
				before your fitting.
			</p>
		</section>
	);
}
