import { MeasurementsAccount } from "@/features/measurements/measurements-account";

export default function AccountMeasurementsPage() {
	return (
		<div className="max-w-3xl space-y-6">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold">My measurements</h1>
				<p className="text-muted-foreground text-sm">
					Dated snapshots for fittings and online orders, plus your
					personalisation and privacy settings.
				</p>
			</div>
			<MeasurementsAccount />
		</div>
	);
}
