import LoginScreen from "./login-screen";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const params = await searchParams;
	const requested = params.redirect ?? params.next;
	const redirectTo = typeof requested === "string" ? requested : undefined;

	return <LoginScreen redirectTo={redirectTo} />;
}
