import Link from "next/link";
import { redirect } from "next/navigation";

import { SignUp } from "@clerk/nextjs";

import { RedirectIfSignedIn } from "@/components/workspace/redirect-if-signed-in";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { publicEnv, publicServiceState } from "@/lib/env";

export default function SignUpPage() {
  if (publicServiceState.clerk && publicEnv.NEXT_PUBLIC_CLERK_SIGN_UP_URL) {
    redirect(publicEnv.NEXT_PUBLIC_CLERK_SIGN_UP_URL);
  }

  if (!publicServiceState.clerk) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="w-full max-w-xl border border-line bg-paper-2 p-8">
          <Pill tone="rose">Clerk not configured</Pill>
          <h1 className="mt-6 font-serif text-5xl leading-none">
            Account creation is unavailable until the Clerk publishable key is configured.
          </h1>
          <p className="mt-6 text-base leading-8 text-muted">
            Add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` to enable the live sign-up surface. Anonymous workspace access is
            disabled.
          </p>
          <div className="mt-8">
            <Link href="/">
              <Button variant="ink">Back home</Button>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <RedirectIfSignedIn>
      <main className="flex min-h-screen items-center justify-center bg-paper px-6 py-8">
        <SignUp />
      </main>
    </RedirectIfSignedIn>
  );
}
