import { SalesScreen } from "@/features/sales-pos/sales-screen";

export default async function StaffSalesPage({
	searchParams,
}: {
	searchParams: Promise<{ reservation?: string | string[] }>;
}) {
	const params = await searchParams;
	const reservation = Array.isArray(params.reservation)
		? params.reservation[0]
		: params.reservation;

	return <SalesScreen reservationId={reservation ?? null} />;
}
