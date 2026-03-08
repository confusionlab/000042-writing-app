"use client";

import Link from "next/link";

import { PricingTable } from "@clerk/nextjs";

import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { publicServiceState } from "@/lib/env";

const fallbackPlans = [
  {
    copy: "All editor modes, local AI fallback, exports, and full workspace features.",
    name: "Studio",
    price: "$24",
  },
  {
    copy: "Everything in Studio plus live AI, analytics, billing-managed seats, and priority support.",
    name: "Press",
    price: "$64",
  },
];

export function PricingPage() {
  return (
    <main className="min-h-screen bg-paper px-6 py-8 text-ink lg:px-10">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-8">
        <div className="flex flex-wrap items-start justify-between gap-6 border border-line bg-paper-2 p-8">
          <div className="space-y-4">
            <Pill tone="rose">Subscription product</Pill>
            <h1 className="max-w-3xl font-serif text-5xl leading-none tracking-[-0.04em]">
              Pricing for focused, structured writing.
            </h1>
            <p className="max-w-2xl text-base leading-8 text-muted">
              Billing is wired for Clerk Pricing Tables when your account and plans are configured. Until then, the app
              renders a concrete fallback so the surrounding product surface is complete.
            </p>
          </div>
          <Link href="/app">
            <Button variant="ink">Open workspace</Button>
          </Link>
        </div>

        {publicServiceState.clerk ? (
          <div className="border border-line bg-paper p-6">
            <PricingTable />
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {fallbackPlans.map((plan) => (
              <article key={plan.name} className="border border-line bg-paper p-6">
                <div className="text-xs uppercase tracking-[0.16em] text-muted">{plan.name}</div>
                <div className="mt-8 font-serif text-5xl leading-none">{plan.price}</div>
                <div className="mt-2 text-sm uppercase tracking-[0.16em] text-muted">per month</div>
                <p className="mt-8 text-sm leading-7 text-muted">{plan.copy}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
