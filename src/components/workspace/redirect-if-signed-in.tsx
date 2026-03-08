"use client";

import { useEffect, type PropsWithChildren } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@clerk/nextjs";

import { Pill } from "@/components/ui/pill";

export function RedirectIfSignedIn({ children }: PropsWithChildren) {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace("/app");
    }
  }, [isLoaded, isSignedIn, router]);

  if (!isLoaded) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="w-full max-w-xl border border-line bg-paper-2 p-8">
          <Pill tone="sage">Loading account</Pill>
        </div>
      </main>
    );
  }

  if (isSignedIn) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="w-full max-w-xl border border-line bg-paper-2 p-8">
          <Pill tone="sage">Redirecting home</Pill>
        </div>
      </main>
    );
  }

  return children;
}
