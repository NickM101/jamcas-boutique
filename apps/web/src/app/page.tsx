import { HeroShowcase } from "@/features/home/hero-showcase";
import { HomeSections } from "@/features/home/home-sections";

export default function Home() {
	return (
		<main className="w-full">
			<h1 className="sr-only">
				Jamcas Boutique · ready-made outfits for every occasion in Chuka
			</h1>
			<HeroShowcase />
			<HomeSections />
		</main>
	);
}
