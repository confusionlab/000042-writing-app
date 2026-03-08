# Writing App

Structured writing workspace built with Next.js 16, React 19, Tailwind CSS 4, Tiptap, dnd-kit, Convex, Clerk, OpenRouter, PostHog, Sentry, and Vercel-ready config.

## What is implemented

- Editorial landing page and pricing surface
- Folder + file workspace shell
- Canonical section / point / beat document model
- Outline, write, and polish modes
- Nested drag-and-drop for sections, points, and beats
- Paragraph-scoped polish editing with Tiptap
- Selection comments and rewrite suggestions
- Batch AI review, structure refinement, label refresh, and freeform-to-outline import
- Markdown, plain text, JSON, and print/PDF export
- Clerk, Convex, OpenRouter, PostHog, and Sentry wiring with graceful local fallbacks

## Local development

1. Install dependencies:

```bash
pnpm install
```

2. Copy envs:

```bash
cp .env.example .env.local
```

3. Start the app:

```bash
pnpm dev
```

Without service keys, the app runs in:

- local demo data mode instead of Convex-backed sync
- local deterministic AI mode instead of OpenRouter
- fallback auth / pricing pages instead of live Clerk flows

## Service setup notes

### Clerk

- Add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
- The app uses `proxy.ts` with `clerkMiddleware` to protect `/app`.
- Pricing uses Clerk `PricingTable` when Clerk is configured.

### Convex

- Add `NEXT_PUBLIC_CONVEX_URL`.
- Configure your Convex deployment, then run:

```bash
pnpm convex:dev
```

- The repo already includes `convex/` schema and function modules.
- Generated Convex types are intentionally stubbed until a deployment is configured.

### OpenRouter

- Add `OPENROUTER_API_KEY`.
- Optional:
  - `OPENROUTER_MODEL`
  - `OPENROUTER_APP_NAME`
- The server AI route uses structured JSON outputs and validates responses with Zod before the frontend applies them.

### PostHog

- Add `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`.
- Browser init is handled from `instrumentation-client.ts`.

### Sentry

- Add `NEXT_PUBLIC_SENTRY_DSN` and optionally `SENTRY_DSN`.
- For source map upload on CI/deploy, also set:
  - `SENTRY_AUTH_TOKEN`
  - `SENTRY_ORG`
  - `SENTRY_PROJECT`

## Verification

Run:

```bash
pnpm typecheck
pnpm lint
pnpm build
```
