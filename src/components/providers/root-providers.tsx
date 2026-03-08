"use client";

import type { PropsWithChildren } from "react";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";

import { publicEnv, publicServiceState } from "@/lib/env";

let convexClient: ConvexReactClient | null = null;

if (publicEnv.NEXT_PUBLIC_CONVEX_URL) {
  convexClient = new ConvexReactClient(publicEnv.NEXT_PUBLIC_CONVEX_URL);
}

function ConvexBoundary({ children }: PropsWithChildren) {
  if (!convexClient) {
    return children;
  }

  if (publicServiceState.clerk) {
    return (
      <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    );
  }

  return <ConvexProvider client={convexClient}>{children}</ConvexProvider>;
}

export function RootProviders({ children }: PropsWithChildren) {
  const clerkSignInUrl = publicEnv.NEXT_PUBLIC_CLERK_SIGN_IN_URL || undefined;
  const clerkSignUpUrl = publicEnv.NEXT_PUBLIC_CLERK_SIGN_UP_URL || undefined;
  const wrapped = (
    <>
      <ConvexBoundary>{children}</ConvexBoundary>
    </>
  );

  if (!publicServiceState.clerk) {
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
