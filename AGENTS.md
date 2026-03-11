# AGENTS.md

## AI Architecture
- Use Convex actions for app AI calls.
- Do not introduce or route app AI flows through Next.js or Vercel server API routes unless the user explicitly asks for that architecture change.
- Keep provider-facing AI request logic in Convex modules by default.
