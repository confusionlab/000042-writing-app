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

- local workspace mode until Convex-backed sync is configured
- local deterministic AI mode instead of OpenRouter
- fallback auth / pricing pages instead of live Clerk flows

## Service setup notes

### Clerk

- Add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
- Set `NEXT_PUBLIC_CLERK_SIGN_IN_URL` and `NEXT_PUBLIC_CLERK_SIGN_UP_URL` when auth should redirect to a shared auth app.
- Add `CLERK_JWT_ISSUER_DOMAIN` for Convex auth.
- The app uses `proxy.ts` with `clerkMiddleware` to protect `/documents`.
- Pricing uses Clerk `PricingTable` when Clerk is configured.
- This product is configured for `write.confusionlab.com`, with shared auth expected at `auth.confusionlab.com`.
- Clerk domain topology for the shared production instance should be managed centrally, not overwritten from this product repo.

### Convex

- Add `NEXT_PUBLIC_CONVEX_URL`.
- Add `CONVEX_DEPLOYMENT` if you want local development to connect to a real Convex deployment instead of demo mode.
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

## Manual platform setup

Set local and hosted environment variables directly in each platform you use:

- Local development: edit `.env.local`.
- Vercel: add project env vars in the Vercel dashboard.
- Convex: configure deployment env vars with the Convex CLI or dashboard.
- Clerk: manage instance settings, domains, redirects, and JWT templates in Clerk.

This repo no longer includes a unified sync layer for platform configuration.

## Verification

Run:

```bash
pnpm typecheck
pnpm lint
pnpm build
```

For a quick local smoke test, run `pnpm dev` after env setup and confirm the app shell loads.
