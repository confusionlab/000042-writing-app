import Link from "next/link";
import { redirect } from "next/navigation";

import { SignIn } from "@clerk/nextjs";

import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { publicEnv } from "@/lib/env";
import { getAppServiceStatus } from "@/lib/service-status";

export default function SignInPage() {
  const serviceStatus = getAppServiceStatus();

  if (serviceStatus.clerk && publicEnv.NEXT_PUBLIC_CLERK_SIGN_IN_URL) {
    redirect(publicEnv.NEXT_PUBLIC_CLERK_SIGN_IN_URL);
  }

  if (!serviceStatus.clerk) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="w-full max-w-xl border border-line bg-paper-2 p-8">
          <Pill tone="rose">
            {serviceStatus.clerkMisconfigured ? "Clerk misconfigured" : "Clerk not configured"}
          </Pill>
          <h1 className="mt-6 font-serif text-5xl leading-none">
            {serviceStatus.clerkMisconfigured
              ? "Authentication is blocked until both Clerk keys are present."
              : "Authentication is wired, but running in local mode."}
          </h1>
          <p className="mt-6 text-base leading-8 text-muted">
            {serviceStatus.clerkMisconfigured
              ? "Set both NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY to enable the live auth surface."
              : "Add your Clerk publishable and secret keys to switch these routes from fallback content to the live auth surface."}
          </p>
          <div className="mt-8">
            <Link href={serviceStatus.clerkMisconfigured ? "/" : "/app"}>
              <Button variant="ink">
                {serviceStatus.clerkMisconfigured ? "Back home" : "Open workspace"}
              </Button>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-6 py-8">
      <SignIn />
    </main>
  );
}
