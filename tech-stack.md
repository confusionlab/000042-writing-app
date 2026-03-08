# Writing App Tech Stack

## 1. Selected Stack

The product will use the following core stack:

- Next.js
- TypeScript
- Tailwind CSS
- Tiptap
- ProseMirror
- dnd-kit
- Convex
- Clerk
- Clerk Billing
- OpenRouter
- Zod
- PostHog
- Vercel
- Sentry

## 2. Why This Stack

This app is not a standard CRUD product and not a standard text editor.

It has three hard requirements:

1. A structured document model with sections, points, and beats
2. Rich editing across multiple modes
3. AI workflows that operate on specific structural and textual ranges

The chosen stack is optimized for those needs.

## 3. Frontend Foundation

### 3.1 Next.js

Use Next.js as the main web application framework.

Why:

- Strong default for modern web app routing
- Good fit for authenticated SaaS products
- Works cleanly with Clerk, Vercel, and Tailwind
- Flexible enough for app pages, settings, onboarding, billing, and editor surfaces

Use it for:

- App shell
- Routing
- Server-side app concerns where needed
- Deployment to Vercel

### 3.2 TypeScript

Use TypeScript across the full app.

Why:

- The document model is structured and should be strongly typed
- AI payloads, editor state, and backend data all benefit from explicit schemas
- Reduces risk when coordinating frontend, backend, and AI transforms

### 3.3 Tailwind CSS

Use Tailwind for UI styling.

Why:

- Fast iteration for product UI
- Easy to maintain a constrained design system
- Works well with a custom editorial visual language
- Good fit for app layout, editor chrome, sidebars, menus, and utilities

Tailwind should support the visual direction already defined in the spec:

- Flat
- Not rounded
- Serif-forward
- Pastel
- Simple

## 4. Editor Foundation

### 4.1 ProseMirror

ProseMirror is the low-level structured editor engine.

Why it matters:

- It supports rich text editing with a real document schema
- It handles selections, cursor movement, transactions, and structural transforms
- It is suitable for custom editing rules where text and structure must stay aligned

This app needs that because polish mode is not just plain text editing. It is a structured editing surface where visible prose must map back to hidden beat boundaries.

### 4.2 Tiptap

Tiptap is the high-level editor toolkit built on top of ProseMirror.

Why use it:

- Easier React integration
- Extension-based architecture
- Faster development than using raw ProseMirror directly
- Practical foundation for custom nodes, comments, and selection-based AI interactions

Use it for:

- Polish mode editor
- Potential shared editor abstractions across write mode and polish mode
- Custom editing commands and structured transformations

### 4.3 Why Not a Plain Textarea or Raw contenteditable

This app should not use a basic textarea or unmanaged `contenteditable` as the main editor foundation.

Reasons:

- They are too fragile for structured editing
- Selection mapping becomes unreliable
- Comments and rewrite targeting become harder
- Preserving section / point / beat semantics becomes much more error-prone

## 5. Document and Interaction Layer

### 5.1 dnd-kit

Use `dnd-kit` for drag-and-drop interactions.

Why:

- Sections, points, and beats are reorderable blocks
- The app needs precise and composable drag-and-drop behavior
- `dnd-kit` is well suited for nested structured movement

Use it for:

- Reordering sections
- Reordering points within sections
- Reordering beats within points
- Potential future cross-container moves with explicit constraints

### 5.2 Zod

Use `Zod` for runtime validation and schema safety.

Why:

- AI responses must be validated before entering the document model
- Shared document payloads should be checked across app boundaries
- Protects against malformed editor or API state

Use it for:

- Document schemas
- AI response schemas
- Form validation
- Settings validation
- Import/export payload validation

## 6. Backend and Data

### 6.1 Convex

Use Convex as the backend and realtime data layer.

Why:

- Excellent fit for collaborative-feeling app state even before multiplayer
- Good developer ergonomics for reactive data
- Useful for cloud-synced writing documents, comments, folders, and AI job state

Use it for:

- User documents
- Folder structure
- Thesis and tone metadata
- Comments
- AI suggestion state
- Revision history metadata if added later
- Realtime synchronization

### 6.2 Recommended Canonical Data Shape

Convex should store the canonical document as structured JSON aligned with the product model.

Recommended shape:

```ts
type Document = {
  id: string
  title: string
  thesis: string
  tone: string[]
  sections: Section[]
}

type Section = {
  id: string
  title: string
  points: Point[]
}

type Point = {
  id: string
  label?: string
  beats: Beat[]
}

type Beat = {
  id: string
  label?: string
  content: string
  leadingBreak?: boolean
}
```

Important recommendation:

- Treat this structured model as the product source of truth
- Do not make exported markdown or rendered prose the canonical data model

### 6.3 Editor State Strategy

Recommended approach:

- Keep the structured section / point / beat document as the canonical persisted model
- Derive Tiptap/ProseMirror editor state from it for polish mode
- Convert polish-mode edits back into the structured model through explicit mapping logic

This is safer than storing only opaque editor JSON as the source of truth.

## 7. Authentication and Billing

### 7.1 Clerk

Use Clerk for authentication and user management.

Why:

- Fast setup for modern web apps
- Good UX for sign-in and account flows
- Good Next.js integration

Use it for:

- Authentication
- User identity
- Session management
- Account UI

### 7.2 Clerk Billing

Use Clerk Billing for subscription management.

Why:

- Keeps billing close to auth and account identity
- Reduces integration surface area for an early product
- Good fit for subscription-based SaaS

Use it for:

- Subscription plans
- Upgrade state
- Billing-gated product access

## 8. AI Layer

### 8.1 OpenRouter

Use OpenRouter as the model gateway.

Why:

- Flexibility to route across models
- Easier experimentation with different providers
- Good fit for multiple AI tasks with different cost/quality tradeoffs

Use it for:

- Freeform-to-outline conversion
- Structure suggestions
- Comment-based rewrites
- AI-generated feedback comments
- Label regeneration

### 8.2 AI Call Pattern

Recommended architecture:

- Client triggers an action
- Convex action performs the model call through OpenRouter
- Response is validated with Zod
- Valid output is converted into document mutations or suggestion records

This keeps AI access server-side and allows:

- Logging
- Validation
- Retry behavior
- Usage metering
- Safer key handling

### 8.3 AI Output Discipline

AI should never write directly into canonical state without validation.

Rules:

- Validate shape first
- Store suggestions separately when appropriate
- Apply edits through explicit mutations
- Preserve auditability for accepted AI changes if revision history is later added

## 9. Analytics and Monitoring

### 9.1 PostHog

Use PostHog for product analytics.

Why:

- Good event instrumentation for SaaS products
- Useful for understanding writing behavior and AI feature adoption
- Suitable for testing onboarding and subscription conversion flows

Useful events:

- Document created
- Section added
- Point added
- Beat added
- Outline imported from AI
- Rewrite suggestion generated
- Rewrite accepted
- Comment created
- Polish mode entered
- Subscription upgraded

### 9.2 Sentry

Use Sentry for error monitoring.

Why:

- Editor bugs can be subtle and high-impact
- AI workflows add failure modes
- Sync and document transforms need reliable monitoring

Use it for:

- Frontend exceptions
- Backend action errors
- Editor transform failures
- AI request failures

## 10. Hosting and Delivery

### 10.1 Vercel

Use Vercel for hosting the web app.

Why:

- Strong fit for Next.js
- Fast deployment workflow
- Good preview environments
- Operational simplicity for an early SaaS product

## 11. Recommended Architecture Summary

Recommended stack summary:

- Next.js for the application
- Tailwind for styling
- Tiptap + ProseMirror for the editor
- dnd-kit for structural drag-and-drop
- Convex for backend and synced data
- Clerk for auth
- Clerk Billing for subscriptions
- OpenRouter for model access
- Zod for validation
- PostHog for analytics
- Sentry for monitoring
- Vercel for hosting

## 12. Key Technical Principles

The stack should be implemented with these rules:

1. The structured document model is the source of truth
2. Editor views are projections over that structure, not separate competing models
3. AI outputs must be validated before mutation
4. Polish mode editing must preserve structure deterministically
5. Drag-and-drop should operate on explicit structural entities, not string parsing

## 13. Likely Future Additions

These are not required immediately, but may be added later:

- Collaboration presence features
- Revision history / version snapshots
- Export pipeline for markdown, PDF, and share links
- Background AI job queue patterns if usage grows
- Search indexing

## 14. Concise Recommendation

This app should be built as a Next.js + Convex web product with Tiptap/ProseMirror as the editor foundation.

That combination best fits the product's core challenge: preserving a strict writing structure while still supporting flexible prose editing, selection-based AI tooling, and cloud-synced interaction.
