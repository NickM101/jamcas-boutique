import { Button } from "@jamcas-boutique/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@jamcas-boutique/ui/components/dropdown-menu";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

export default function UserMenu() {
	const router = useRouter();
	const { data: session, isPending } = authClient.useSession();

	if (isPending) {
		return <Skeleton className="h-9 w-24" />;
	}

	if (!session) {
		return (
			<Link href="/login">
				<Button variant="outline">Sign In</Button>
			</Link>
		);
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button variant="outline" />}>
				{session.user.name}
			</DropdownMenuTrigger>
			<DropdownMenuContent className="bg-card">
				<DropdownMenuGroup>
					<DropdownMenuLabel>My Account</DropdownMenuLabel>
					<DropdownMenuSeparator />
					<DropdownMenuItem>{session.user.email}</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem onClick={() => router.push("/account/orders")}>
						My orders
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => router.push("/account/returns")}>
						Returns
					</DropdownMenuItem>
					<DropdownMenuItem
						onClick={() => router.push("/account/reservations")}
					>
						My reservations
					</DropdownMenuItem>
					<DropdownMenuItem
						onClick={() => router.push("/account/measurements")}
					>
						Measurements
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => router.push("/account/loyalty")}>
						Loyalty
					</DropdownMenuItem>
					<DropdownMenuItem
						onClick={() => router.push("/account/notifications")}
					>
						Notifications
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onClick={() => {
							authClient.signOut({
								fetchOptions: {
									onSuccess: () => {
										router.push("/");
									},
								},
							});
						}}
					>
						Sign Out
					</DropdownMenuItem>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
