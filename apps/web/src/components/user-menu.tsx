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
import { ChevronDown, LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { authClient } from "@/lib/auth-client";

export default function UserMenu() {
	const router = useRouter();
	const { data: session, isPending } = authClient.useSession();

	if (isPending) {
		return <Skeleton className="h-10 w-10 rounded-full sm:w-24" />;
	}

	if (!session) {
		return (
			<Button
				render={<Link href="/login" />}
				nativeButton={false}
				className="h-10 gap-1.5 rounded-full px-3 text-sm font-semibold shadow-sm sm:px-4"
			>
				<LogIn aria-hidden="true" className="size-4" />
				<span className="hidden sm:inline">Sign in</span>
			</Button>
		);
	}

	const firstName = session.user.name.split(" ")[0] ?? session.user.name;
	const initial = firstName.charAt(0).toUpperCase();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="outline"
						className="border-border/70 bg-secondary/40 h-10 gap-2 rounded-full px-2 sm:px-3"
					/>
				}
			>
				<span
					aria-hidden="true"
					className="bg-primary/10 text-primary grid size-7 place-items-center rounded-full text-xs font-bold"
				>
					{initial}
				</span>
				<span className="hidden max-w-24 truncate text-sm sm:inline">
					{firstName}
				</span>
				<ChevronDown
					aria-hidden="true"
					className="text-muted-foreground hidden size-3.5 sm:block"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent className="bg-card w-56">
				<DropdownMenuGroup>
					<DropdownMenuLabel>My Account</DropdownMenuLabel>
					<DropdownMenuSeparator />
					<DropdownMenuItem>{session.user.email}</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem onClick={() => router.push("/account")}>
						My account
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => router.push("/account/orders")}>
						My purchases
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
					<DropdownMenuItem onClick={() => router.push("/wishlist")}>
						Wishlist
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
