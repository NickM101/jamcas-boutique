"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

const themes = ["light", "dark", "system"] as const;
type Theme = (typeof themes)[number];

function isTheme(value: string | undefined): value is Theme {
	return value !== undefined && themes.includes(value as Theme);
}

export function ModeToggle({ className }: { className?: string }) {
	const { theme, setTheme } = useTheme();
	const [mounted, setMounted] = useState(false);

	useEffect(() => setMounted(true), []);

	const current: Theme = mounted && isTheme(theme) ? theme : "system";
	const next = themes[(themes.indexOf(current) + 1) % themes.length];
	const Icon = current === "light" ? Sun : current === "dark" ? Moon : Monitor;

	return (
		<button
			type="button"
			onClick={() => setTheme(next)}
			aria-label={`Theme: ${current}. Switch to ${next}`}
			title={`Theme: ${current}`}
			className={className}
		>
			<Icon aria-hidden="true" className="size-5" />
		</button>
	);
}
