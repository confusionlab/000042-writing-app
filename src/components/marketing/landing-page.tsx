import Link from "next/link";

import { ArrowRight, BookOpenText, LockKeyhole, MessageSquareText, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";

const principles = [
  {
    body: "Write in sections, points, and beats instead of dumping prose into one endless surface.",
    title: "Atomic structure",
  },
  {
    body: "Draft, reorder, and refine without losing sight of the logic holding the piece together.",
    title: "Visible intent",
  },
  {
    body: "Ask for outlines, rewrites, and editorial feedback directly inside the writing workflow.",
    title: "Embedded AI",
  },
];

const surfaces = [
  "Outline mode for fast structural thinking",
  "Draft mode for drafting with the hierarchy visible",
  "Polish mode for paragraph editing and rewrite selection",
  "Folders, exports, billing, analytics, and service-ready wiring",
];

export function LandingPage({ clerkEnabled }: { clerkEnabled: boolean }) {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="border-b border-line">
        <div className="mx-auto grid min-h-screen w-full max-w-[1500px] grid-cols-1 gap-10 px-6 py-8 lg:grid-cols-[1.2fr_0.8fr] lg:px-10">
          <div className="flex flex-col justify-between border border-line bg-paper-2 p-8 lg:p-12">
            <div className="space-y-6">
              <Pill tone="sage">Intentional writing tool</Pill>
              <h1 className="max-w-4xl text-balance font-serif text-6xl leading-[0.92] tracking-[-0.04em] sm:text-7xl lg:text-8xl">
                Structure before style.
              </h1>
              <p className="max-w-2xl text-lg leading-8 text-muted sm:text-xl">
                A writing environment for short-to-medium-form work where sections, points, and beats stay visible
                through drafting, revision, and AI-assisted editing.
              </p>
            </div>

            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/sign-in">
                <Button variant="ink" className="gap-2">
                  Sign in
                  <ArrowRight className="size-4" />
                </Button>
              </Link>
              <Link href="/sign-up">
                <Button className="gap-2">
                  Create account
                  <LockKeyhole className="size-4" />
                </Button>
              </Link>
              <Link href="/pricing">
                <Button variant="ghost">{clerkEnabled ? "See plans" : "Auth required"}</Button>
              </Link>
            </div>
          </div>

          <div className="grid grid-rows-[auto_1fr] gap-6">
            <div className="grid gap-4 sm:grid-cols-3">
              {principles.map((principle, index) => (
                <article key={principle.title} className="border border-line bg-paper p-5">
                  <div className="text-xs uppercase tracking-[0.18em] text-muted">0{index + 1}</div>
                  <h2 className="mt-8 font-serif text-3xl leading-tight">{principle.title}</h2>
                  <p className="mt-4 text-sm leading-7 text-muted">{principle.body}</p>
                </article>
              ))}
            </div>

            <div className="grid gap-6 border border-line bg-paper p-6 sm:grid-cols-[0.9fr_1.1fr] lg:p-8">
              <div className="space-y-5">
                <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                  <BookOpenText className="size-4" />
                  Editorial workflow
                </div>
                <p className="font-serif text-4xl leading-tight">
                  Not a blank page. Not a chat box. A compositional system.
                </p>
                <p className="max-w-lg text-sm leading-7 text-muted">
                  The app treats structure as product data. AI sees the structure first, rewrites stay local, and
                  polish mode never dissolves the section / point / beat model underneath the prose.
                </p>
              </div>

              <div className="grid gap-3">
                {surfaces.map((surface, index) => (
                  <div key={surface} className="flex items-start justify-between gap-4 border border-line bg-paper-2 p-4">
                    <div>
                      <div className="text-xs uppercase tracking-[0.16em] text-muted">Surface {index + 1}</div>
                      <div className="mt-2 text-sm leading-7">{surface}</div>
                    </div>
                    {index % 2 === 0 ? (
                      <Sparkles className="mt-1 size-4 text-muted" />
                    ) : (
                      <MessageSquareText className="mt-1 size-4 text-muted" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
