"use client";

import Link from "next/link";

import { useAuth } from "@clerk/nextjs";

import { Button } from "@/components/ui/button";

export function WorkspaceAuthControls({ clerkEnabled }: { clerkEnabled: boolean }) {
  if (!clerkEnabled) {
    return null;
  }

  return <WorkspaceAuthControlsInner />;
}

function WorkspaceAuthControlsInner() {
  const { isSignedIn } = useAuth();

  if (isSignedIn) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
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
    </div>
  );
}
