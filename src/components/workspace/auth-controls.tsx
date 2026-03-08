"use client";

import Link from "next/link";

import { UserButton, useAuth } from "@clerk/nextjs";

import { Button } from "@/components/ui/button";

export function WorkspaceAuthControls({ clerkEnabled }: { clerkEnabled: boolean }) {
  if (!clerkEnabled) {
    return null;
  }

  return <WorkspaceAuthControlsInner />;
}

function WorkspaceAuthControlsInner() {
  const { isSignedIn } = useAuth();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {isSignedIn ? (
        <div className="flex items-center gap-3 border border-line bg-paper px-3 py-2">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Account</div>
          <UserButton />
        </div>
      ) : (
        <>
          <Link href="/sign-in">
            <Button type="button" variant="ink">
              Sign in
            </Button>
          </Link>
          <Link href="/sign-up">
            <Button type="button" variant="line">
              Create account
            </Button>
          </Link>
        </>
      )}
    </div>
  );
}
