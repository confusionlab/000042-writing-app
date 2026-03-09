____________# Writing App Spec

## 1. Product Summary

This product is a web-based writing app for structured, intentional writing.

It is not a general-purpose freeform editor. It is an opinionated writing environment built around:

1. Atomic writing structure
2. AI-assisted structuring, rewriting, and editorial feedback

The core philosophy is:

- Structure is a first-class citizen
- Writing should stay intentional and focused
- AI should be embedded directly into the writing workflow, not used through copy-paste to external chat tools

The target output is not very long-form writing. The ideal scope is:

- A short essay
- A single section
- A chapter in a book
- A compact multi-section piece

Each document should remain readable as a structured composition with a few sections and a few paragraphs per section.

Working motto:

- Intentionality and focus

## 2. Core Product Principles

### 2.1 Opinionated Structure

Every document is composed from a fixed hierarchy:

- Section
- Point
- Beat

This hierarchy is mandatory and defines both the writing model and the editing experience.

### 2.2 Atomic Composition

The smallest writing unit is the beat.

- A beat contains one sentence or a few sentences
- Multiple beats form a point
- A point corresponds to a paragraph
- Multiple points form a section

In practical terms:

- Beat = one small unit of meaning
- Point = one paragraph-level idea
- Section = one grouped topic within the piece

### 2.3 Intentional Naming

Sections, points, and beats are all named.

- Section names are real headings that appear in final output
- Point names are internal intent labels
- Beat names are internal intent labels

Point and beat names should be:

- Short
- Concise
- Functional
- Easy to skim
- Focused on intention, not prose quality

They should act more like tags or compact descriptions than finished writing.

This allows both the writer and the AI to quickly understand structure and flow without getting distracted by polished language too early.

### 2.4 Embedded AI Collaboration

AI is not a separate chat surface. It is part of the writing system.

AI should help with:

- Converting messy input into structured writing
- Improving structure
- Rewriting selected passages based on comments
- Reviewing writing and leaving targeted editorial feedback

## 3. Primary Features

## 3.1 Feature One: Atomic Structured Writing

The app centers the document structure itself.

Users should be able to:

- Create and edit sections, points, and beats
- Name each section, point, and beat
- Draft prose at the beat level
- Rearrange sections, points, and beats via drag-and-drop
- View the same document in multiple editing modes

The hierarchy should always be explicit and manipulable.

## 3.2 Feature Two: AI Integration

AI support is a core feature, not an add-on.

Primary AI use cases:

1. Structure generation
2. Outline refinement
3. Rewrite generation from comments
4. AI-generated editorial comments
5. Batch and iterative revision workflows

Examples:

- User pastes a voice memo transcript, freeform notes, or rough draft text
- AI converts it into sections, points, and beats
- User reviews and edits that structure
- In polish mode, user comments on a sentence or passage
- AI returns 3 to 5 rewrite options based on the specific comment

## 4. Document Model

Each document is a structured file-like entity with metadata and content.

### 4.1 Document Metadata

Each file contains:

- Title
- Thesis
- Tone

#### Title

The name of the document.

#### Thesis

A short statement of purpose for the document.

Requirements:

- 1 to 2 sentences
- Concise
- Direct
- Explains what the writing is trying to do

Purpose:

- Keeps the writer focused
- Gives AI a clear target when suggesting structure or edits

#### Tone

A compact description of desired writing tone.

Expected format:

- Short bullet list or similarly compact structured list

Examples of tone guidance:

- Precise
- Reflective
- Calm
- Sharp
- Personal but restrained

Purpose:

- Keeps revisions aligned with intended voice
- Gives AI constraints for rewrite suggestions

### 4.2 Content Hierarchy

Document structure:

1. Document
2. Sections
3. Points within sections
4. Beats within points
5. Beat prose content

Suggested conceptual schema:

```text
Document
  title
  thesis
  tone[]
  sections[]

Section
  id
  title
  points[]

Point
  id
  label
  beats[]

Beat
  id
  label
  content
  leadingBreak
```

Authoring rules:

- A point may exist with zero beats
- A beat may exist with empty content
- Empty points and empty beats should remain visible in the UI as blank editable blocks so the user can type directly into them
- Beat and point labels are optional
- If a point label is missing, the UI should show a placeholder such as `Point #1`
- If a beat label is missing, the UI should show a placeholder such as `Beat #1`
- Placeholder numbering should reflect the current visible order within its parent container
- A beat may optionally declare a visual line break before itself without becoming a new point

### 4.3 Output Semantics

Only section titles appear as headings in exported/final writing.

Point and beat labels are editorial scaffolding and are not part of the final rendered piece by default.

Final prose is derived from beat content:

- Beats combine into a paragraph
- Points combine into a section
- Sections combine into the full piece
- A beat-level line break may appear inside a point for emphasis without changing the point into multiple paragraphs

## 5. Editing Modes

The same document can be viewed in three primary modes.

## 5.1 Outline Mode

Purpose:

- Fast structural overview
- Planning
- Reordering
- High-level thinking

Visible elements:

- Section titles
- Point labels
- Beat labels

Hidden elements:

- Full beat prose

Behavior:

- Dense, skimmable presentation
- Optimized for seeing the entire flow at a glance
- Point and beat labels should read like concise intent markers
- Supports drag-and-drop reordering of sections, points, and beats

This mode should make it easy to understand the logic and movement of the document without reading full prose.

## 5.2 Draft Mode

Purpose:

- Drafting and developing the actual prose

Visible elements:

- Section titles
- Point labels
- Beat labels
- Beat prose content

Behavior:

- Each beat is displayed as its own block
- Beats do not collapse into continuous prose
- Each beat appears on its own line or block, similar to block-based editors like Notion
- Hierarchy remains visible while writing
- Supports drag-and-drop reordering of sections, points, and beats
- A beat may visually indicate that it starts after an intentional line break within the same point

This mode keeps structure visible while allowing the writer to draft actual sentences.

## 5.3 Polish Mode

Purpose:

- Editorial review
- Sentence-level refinement
- Traditional reading and editing pass

Visible presentation:

- Section headings
- Continuous paragraph prose

Behavior:

- Beat block boundaries are visually condensed away
- Paragraphs render like traditional prose
- The editing experience feels closer to a standard document editor
- The structure remains semantically grounded in the underlying section/point/beat model even if the UI is more prose-like

Editing behavior:

- User can select a sentence or passage
- A comment affordance appears
- User writes a specific editorial instruction
- AI returns 3 to 5 rewrite options for that exact selection

Direct editing behavior:

- Users can edit condensed prose directly in polish mode
- Direct editing must not break the underlying section / point / beat structure
- Polish mode should preserve structure by mapping prose edits back into the existing beat model using deterministic rules

Structural constraints:

- Each point still remains one paragraph-level container
- Each paragraph in polish mode maps to exactly one point
- Direct text editing should be allowed freely within a single paragraph
- Direct text editing should not silently merge two points or split one point into multiple points
- If a user attempts an edit across paragraph boundaries, the UI should either block it or convert it into an explicit structural operation instead of guessing

This mode should support both:

- A focused iterative workflow on one passage
- A batch feedback workflow across the entire document

## 6. Writing and Layout Behavior

## 6.1 Block Model in Outline and Draft Modes

In outline mode and draft mode:

- Sections, points, and beats behave like blocks
- Beats are individually movable
- Points are individually movable
- Sections are individually movable
- Reordering should feel direct and lightweight

The interaction model should feel closer to a structured block editor than a raw text editor.

## 6.2 Prose Condensation in Polish Mode

In polish mode:

- Beat boundaries are not shown as separate line-broken blocks
- Multiple beats within a point are rendered as a normal paragraph
- The document reads as regular writing
- A beat may insert a single intentional line break inside the rendered paragraph flow for emphasis

This allows the user to evaluate rhythm, transitions, and sentence quality in a more natural reading form.

## 6.3 Intra-Point Line Breaks

The system should support intentional line breaks between beats inside the same point.

Purpose:

- Allow emphasis or pacing shifts
- Preserve rhetorical impact without forcing the writer to create a new point

Example use case:

- A point contains a short opening or closing sentence separated by a line break for emphasis

Rule:

- A line break between two beats does not create a new point
- A point remains the paragraph-level structural unit even if one or more beat boundaries render with a line break

Suggested model:

- Store this as a beat-level formatting flag such as `leadingBreak`
- The break belongs to the following beat, meaning "render a line break before this beat"

Rendering by mode:

- Outline mode: show the beat as a normal outline item, optionally with a subtle marker if needed
- Draft mode: show the break explicitly between beats so the writer can understand pacing
- Polish mode: render the line break in the prose view while keeping the content inside the same point

Export semantics:

- The exported result may contain a single line break inside a point when that break is intentional
- This should not be interpreted as a paragraph break unless the user explicitly converts it into a new point

## 6.4 Selection Mapping in Polish Mode

When polish mode renders prose, the app should still preserve hidden source mapping back to the underlying beats.

Conceptually:

- A paragraph is rendered from the ordered beats inside one point
- Each beat contributes a text range to the final paragraph
- The rendered paragraph should retain invisible offset metadata so selections can be mapped back to source beats

This means a text selection in polish mode can resolve to:

- A range inside one beat
- A range spanning multiple consecutive beats within one point
- A full beat
- Multiple full beats within one point

For direct text editing in MVP, edits should be constrained to a single point.

Commenting may later support broader selections, but direct prose editing should remain structurally local.

Selections may include an intentional intra-point line break if it falls within the selected beat range.

## 6.5 Beat Preservation Rules in Polish Mode

When a user edits prose in polish mode, the app should apply the smallest structural change possible.

### Case 1: Edit fully inside one beat

Rule:

- Update only that beat's `content`
- Keep the beat in place
- Keep neighboring beats unchanged
- Keep the beat label unchanged unless the user edits the label separately

### Case 2: Edit spans multiple beats within one point

Rule:

- Treat the touched beats as one editable range
- Replace only the affected range
- Re-segment the edited text back into beats after the edit
- Leave untouched beats before and after the selection unchanged

Resegmentation principle:

- Use minimal structural change
- Prefer preserving the existing number of beats when the edited text still fits that shape
- If the edited text clearly becomes shorter or longer, allow the affected beats to merge or split

Practical behavior:

- If multiple beats become one continuous thought, they may merge into fewer beats
- If one edited region now contains multiple distinct sentence groups, it may split into more beats
- This merge/split behavior applies only inside the edited range, not the entire point
- If the edited range includes an intentional intra-point line break, the break should be preserved unless the replacement clearly removes that rhetorical separation

### Case 3: Edit attempts to cross point boundaries

Rule:

- Do not guess
- The UI should prevent or interrupt this action
- If supported later, it should become an explicit restructure action such as "merge points" or "move sentence to previous paragraph"

## 6.6 Labels After Polish-Mode Edits

Point and beat labels are internal intent labels, not guaranteed summaries of final prose.

After direct prose edits:

- Untouched labels remain unchanged
- Labels on edited beats may become stale
- The system may keep them temporarily, but should surface that they may need refresh

Suggested behavior:

- If an edited beat still roughly matches its prior intent, keep the existing label
- If an edited beat changes meaning substantially, clear the label or mark it for rename suggestion
- The UI may offer a quick action such as "Regenerate beat labels" or "Refresh point/beat labels"

This preserves writing flow without forcing users to rename structure on every sentence edit.

## 7. AI Workflows

## 7.1 Freeform to Structured Outline

Users can input:

- Voice note transcription
- Rough notes
- Freeform text
- Messy draft text

AI should transform that input into:

- Title suggestion optionally
- Thesis suggestion optionally
- Structured sections
- Point labels
- Beat labels
- Draft beat prose where appropriate

The output should conform to the app's section/point/beat model so the user can immediately continue editing inside the structured workflow.

## 7.2 AI-Assisted Structuring

AI can help refine structure by:

- Splitting an overloaded point into multiple points
- Breaking a long beat into smaller beats
- Suggesting missing beats
- Renaming points and beats for clarity
- Reordering content for stronger flow

## 7.3 Comment-Based Rewrite Generation

In polish mode, the user can select a sentence or passage and leave a comment.

Example intent:

- "Make this sharper"
- "Less abstract"
- "More restrained"
- "Tie this back to the thesis"
- "Cut repetition"

After the comment is submitted, AI generates 3 to 5 rewrite options.

User-configurable behavior:

- Number of options generated
- Immediate generation on comment submit, or not

The user can then:

- Pick one option
- Reject all options
- Refine the comment and regenerate
- Add follow-up guidance

## 7.4 AI-Generated Editorial Feedback

The user can ask AI to review the writing and leave comments proactively.

AI should:

- Inspect the document
- Leave targeted comments on specific passages
- Explain what may be improved
- Generate 3 to 5 rewrite options attached to those comments

Then the user can:

- Accept one suggestion directly
- Ignore the comment
- Add follow-up instruction and regenerate options

## 7.5 Revision Modes

The product should support two revision patterns.

### Iterative Instant Revision

Workflow:

1. Select one sentence or passage
2. Leave comment
3. Receive rewrite options immediately
4. Iterate until satisfied
5. Move to next passage

Best for:

- High-attention polishing
- Dialing in critical lines

### Batch Revision Pass

Workflow:

1. Read through the document
2. Leave multiple comments across the draft
3. Trigger generation later or in batch
4. Review suggestions across the document

Best for:

- Broader editorial passes
- Early or mid-stage revision rounds

## 8. Storage and File Model

The app should feel file-oriented.

Each writing project is a file-like document with its own:

- Title
- Thesis
- Tone
- Structured content
- AI comments and suggestions

The mental model is similar to a markdown file, but with additional constraints and richer structure.

It is not plain markdown.

It is better understood as:

- A structured writing file
- With a constrained hierarchy
- With metadata
- With AI-native editing features

## 8.1 Folder Organization

The app should include folders so users can group and organize files.

Examples:

- Essays
- Book drafts
- Research notes
- Newsletter drafts

Folders are organizational containers only and do not alter document structure.

## 8.2 Cloud Sync

The product is cloud-based and synced across sessions/devices.

Requirements:

- Fast loading
- Low-friction editing
- Reliable syncing

The app should feel responsive enough that the structured workflow does not feel heavy.

## 9. Export and Final Writing Model

Final output should render as conventional writing.

By default:

- Section titles render as headings
- Point labels do not render
- Beat labels do not render
- Beat prose merges into paragraph prose according to point boundaries

Simplified final shape:

```text
# Section Title

Paragraph from Point 1

Paragraph from Point 2
```

The author writes atomically, but the reader sees polished prose.

## 10. Product Positioning

This is a subscription-based web product.

Positioning summary:

- A structured writing tool for short-to-medium-form composition
- Designed for intentional, high-focus writing
- AI-native without requiring external chat workflows
- More opinionated than a blank-page editor
- More writing-focused than a generic document app

## 11. Visual Design Direction

The product should follow a restrained editorial interface style.

Core aesthetic:

- Flat
- Not rounded
- Serif-forward
- Pastel
- Simple

### 11.1 Shape Language

The interface should avoid soft, pill-like UI patterns.

Guidelines:

- Prefer square or near-square corners
- Use flat surfaces over elevated card-heavy UI
- Avoid bubbly controls and overly friendly consumer-app styling
- Use borders, spacing, and typography for hierarchy more than shadows or rounded containers

### 11.2 Typography

Typography should feel literary, editorial, and intentional.

Guidelines:

- Serif should be the primary visual voice
- The type system should feel suitable for reading and writing, not dashboard-like
- Headings and long-form text should both benefit from the chosen serif direction
- Supporting UI text may use a secondary typeface if needed, but the overall impression should remain serif-led

### 11.3 Color Direction

The interface should use a soft pastel palette.

Guidelines:

- Prefer muted, calm colors over saturated product-style accents
- Keep contrast strong enough for readability even within a pastel palette
- Use color sparingly and intentionally so the interface stays focused
- The palette should support long writing sessions without feeling loud or sterile

### 11.4 Simplicity Standard

Simplicity here means reduction, not emptiness.

The interface should:

- Feel clean and quiet
- Avoid visual clutter
- Avoid decorative UI that competes with the writing
- Preserve enough structure and density that the writing hierarchy remains easy to scan

The result should feel more like a focused editorial tool than a generic SaaS dashboard.

## 12. Key UX Characteristics

The product should feel:

- Fast
- Calm
- Intentional
- Structured
- Precise
- Low-friction

It should avoid:

- Blank-page ambiguity
- Overly flexible document formatting
- Chat-first AI UX that breaks writing flow
- Heavy enterprise complexity

## 13. Suggested MVP Scope

An MVP could include:

1. Account system
2. Cloud-synced documents
3. Folder organization
4. Title, thesis, and tone metadata
5. Section / point / beat document model
6. Outline mode
7. Draft mode
8. Polish mode
9. Drag-and-drop reordering
10. AI import from freeform text into structure
11. Comment-based rewrite suggestions
12. AI-generated comments on passages

## 14. Open Product Questions

These points are implied but not yet fully specified.

### 14.1 AI Suggestion Persistence

Need to define:

- Whether comments and AI suggestions are permanently stored
- Whether suggestion history is versioned
- Whether accepted suggestions remain auditable

### 14.2 Export Formats

Need to define:

- Plain text export
- Markdown export
- PDF or share link export

### 14.3 Collaboration Scope

Need to define later whether the app is:

- Single-player only at first
- Or collaborative in a later version

Current description suggests the Google Docs comparison is about comments UX, not real-time multiplayer.

## 15. Concise Product Definition

This app is a web-based, subscription writing tool for structured short-to-medium-form composition.

Its foundation is a fixed hierarchy of sections, points, and beats.

Writers first shape thinking through concise structural labels, then draft prose at the beat level, then refine the writing in a condensed editorial mode.

AI is integrated directly into this workflow to:

- turn messy input into structure,
- strengthen outlines,
- leave editorial comments,
- and generate rewrite options from specific feedback.

The product is opinionated by design. It prioritizes intentionality, focus, and clarity over open-ended formatting freedom.

---
