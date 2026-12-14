"use client";

import type { PropsWithChildren } from "react";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";

import { publicEnv } from "@/lib/env";

let convexClient: ConvexReactClient | null = null;

if (publicEnv.NEXT_PUBLIC_CONVEX_URL) {
  convexClient = new ConvexReactClient(publicEnv.NEXT_PUBLIC_CONVEX_URL);
}

function ConvexBoundary({
  children,
  clerkEnabled,
}: PropsWithChildren<{ clerkEnabled: boolean }>) {
  if (!convexClient) {
    return children;
  }

  if (clerkEnabled) {
    return (
      <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    );
  }

  return <ConvexProvider client={convexClient}>{children}</ConvexProvider>;
}

export function RootProviders({
  children,
  clerkEnabled,
}: PropsWithChildren<{ clerkEnabled: boolean }>) {
  const clerkSignInUrl = publicEnv.NEXT_PUBLIC_CLERK_SIGN_IN_URL || undefined;
  const clerkSignUpUrl = publicEnv.NEXT_PUBLIC_CLERK_SIGN_UP_URL || undefined;
  const wrapped = (
    <>
      <ConvexBoundary clerkEnabled={clerkEnabled}>{children}</ConvexBoundary>
    </>
  );

  if (!clerkEnabled) {
    return wrapped;
  }

  return (
    <ClerkProvider
      appearance={{
        variables: {
          colorBackground: "#f5efe7",
          colorInputBackground: "#f5efe7",
          colorInputText: "#241f1b",
          colorPrimary: "#241f1b",
          colorText: "#241f1b",
          fontFamily: "var(--font-ui)",
        },
      }}
      afterSignOutUrl={clerkSignInUrl ?? "/"}
      signInUrl={clerkSignInUrl}
      signUpUrl={clerkSignUpUrl}
    >
      {wrapped}
    </ClerkProvider>
  );
}
