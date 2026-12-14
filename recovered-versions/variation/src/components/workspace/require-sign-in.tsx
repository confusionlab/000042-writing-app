"use client";

import { useEffect, type PropsWithChildren } from "react";
import { useRouter } from "next/navigation";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";

import { Pill } from "@/components/ui/pill";

export function RequireSignIn({
  children,
  clerkEnabled,
}: PropsWithChildren<{ clerkEnabled: boolean }>) {
  if (!clerkEnabled) {
    return <RedirectToLocalSignIn />;
  }

  return <RequireSignInWithClerk>{children}</RequireSignInWithClerk>;
}

function RedirectToLocalSignIn() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/sign-in?reason=auth-unavailable");
  }, [router]);

  return (
    <main className="min-h-screen bg-paper p-6">
      <div className="border border-line bg-paper-2 p-8">
        <Pill tone="rose">Redirecting to sign in</Pill>
      </div>
    </main>
  );
}

function RequireSignInWithClerk({ children }: PropsWithChildren) {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8">
          <Pill tone="sage">Loading account</Pill>
        </div>
      </main>
    );
  }

  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }

  return children;
}
