import { OccasionIndex } from "@/features/catalogue/occasion-index";

export default function OccasionsPage() {
	return (
		<main className="mx-auto w-full max-w-[1600px] px-4 py-6">
			<header className="mb-6 space-y-2">
				<p className="text-muted-foreground text-xs tracking-widest uppercase">
					Shop by occasion
				</p>
				<h1 className="text-2xl font-semibold sm:text-3xl">
					What are you dressing for?
				</h1>
				<p className="text-muted-foreground max-w-2xl text-sm">
					Weddings, church, office days and date nights. Pick an occasion to see
					the pieces styled for it.
				</p>
			</header>
			<OccasionIndex />
		</main>
	);
}
