import Link from "next/link";
import { redirect } from "next/navigation";

import { SignUp } from "@clerk/nextjs";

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
          <Pill tone="sage">Service-ready fallback</Pill>
          <h1 className="mt-6 font-serif text-5xl leading-none">
            Billing and auth routes stay visible before keys are added.
          </h1>
          <p className="mt-6 text-base leading-8 text-muted">
            The rest of the app is fully usable now. Configure Clerk later and these pages will switch to the live
            hosted flows automatically.
          </p>
          <div className="mt-8">
            <Link href="/pricing">
              <Button variant="ink">See pricing</Button>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-6 py-8">
      <SignUp />
    </main>
  );
}
