"use client";

import { useState } from "react";

import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";

export default function LoginScreen({ redirectTo }: { redirectTo?: string }) {
	const [showSignIn, setShowSignIn] = useState(false);

	return showSignIn ? (
		<SignInForm
			redirectTo={redirectTo}
			onSwitchToSignUp={() => setShowSignIn(false)}
		/>
	) : (
		<SignUpForm
			redirectTo={redirectTo}
			onSwitchToSignIn={() => setShowSignIn(true)}
		/>
	);
}
