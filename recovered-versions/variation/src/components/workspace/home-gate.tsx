"use client";

import { useAuth } from "@clerk/nextjs";

import { LandingPage } from "@/components/marketing/landing-page";
import { Pill } from "@/components/ui/pill";
import { type AppServiceStatus } from "@/lib/service-status";

import { OrganizationShell } from "./organization-shell";

export function HomeGate({ serviceStatus }: { serviceStatus: AppServiceStatus }) {
  if (!serviceStatus.clerk) {
    return <LandingPage clerkEnabled={false} />;
  }

  return <HomeGateWithClerk serviceStatus={serviceStatus} />;
}

function HomeGateWithClerk({ serviceStatus }: { serviceStatus: AppServiceStatus }) {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-6">
        <div className="w-full max-w-xl border border-line bg-paper-2 p-8">
          <Pill tone="sage">Loading account</Pill>
        </div>
      </main>
    );
  }

  if (!isSignedIn) {
    return <LandingPage clerkEnabled />;
  }

  return <OrganizationShell serviceStatus={serviceStatus} />;
}
