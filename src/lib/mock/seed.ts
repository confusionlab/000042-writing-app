import {
  type CommentThread,
  type Folder,
  type Suggestion,
  type WorkspaceSnapshot,
  createDocument,
  createEmptyBeat,
  createEmptyPoint,
  createFolder,
  stampNow,
  workspaceSnapshotSchema,
} from "@/lib/domain/schema";
import { createId } from "@/lib/utils";

const essaysFolder = createFolder(
  "Essays",
  "sage",
  "Short-form drafts, op-eds, and compact reflective pieces.",
);

const chaptersFolder = createFolder(
  "Book Chapters",
  "rose",
  "Longer chapter-shaped drafts that still follow the section / point / beat model.",
);

const notesFolder = createFolder(
  "Research Notes",
  "sky",
  "Messy thinking, transcripts, and imported fragments waiting for structure.",
);

const essayDocument = createDocument(essaysFolder.id, {
  sections: [
    {
      id: createId("section"),
      points: [
        createEmptyPoint({
          beats: [
            createEmptyBeat({
              content:
                "Intentional writing starts before prose arrives. It starts with a visible decision about what the piece is trying to do.",
              label: "Frame the premise",
            }),
            createEmptyBeat({
              content:
                "That decision is small enough to scan, but concrete enough to constrain the next sentence.",
              label: "Define the constraint",
            }),
          ],
          label: "Structure as premise",
        }),
        createEmptyPoint({
          beats: [
            createEmptyBeat({
              content:
                "When the unit of work is a beat instead of an entire paragraph, revision stops feeling like demolition.",
              label: "Shrink the unit",
            }),
            createEmptyBeat({
              content:
                "The writer can tighten one move, keep the surrounding logic intact, and stay inside the draft rather than starting over.",
              label: "Protect momentum",
            }),
          ],
          label: "Why beats matter",
        }),
      ],
      title: "Writing Is Easier When the Shape Is Visible",
    },
    {
      id: createId("section"),
      points: [
        createEmptyPoint({
          beats: [
            createEmptyBeat({
              content:
                "AI is useful here only if it reads the structure first and treats the prose as material inside that structure.",
              label: "Put AI in context",
            }),
            createEmptyBeat({
              content:
                "A rewrite without structural awareness tends to smooth language while erasing intent.",
              label: "Name the risk",
              leadingBreak: true,
            }),
            createEmptyBeat({
              content:
                "A rewrite with structural awareness can sharpen one move without blurring the whole piece.",
              label: "Name the gain",
            }),
          ],
          label: "AI in the workflow",
        }),
      ],
      title: "Why Embedded AI Needs Guardrails",
    },
  ],
  thesis:
    "Writers stay more focused when structure is explicit, editable, and visible throughout drafting and revision.",
  title: "Structure Before Style",
  tone: ["Precise", "Calm", "Editorial", "Personal but restrained"],
});

const chapterDocument = createDocument(chaptersFolder.id, {
  sections: [
    {
      id: createId("section"),
      points: [
        createEmptyPoint({
          beats: [
            createEmptyBeat({
              content:
                "Every chapter needs a hinge: a sentence where the reader understands not just what happened, but why the sequence belongs here.",
              label: "Define the hinge",
            }),
            createEmptyBeat({
              content:
                "Without that hinge, scenes accumulate but the chapter never turns.",
              label: "State the failure mode",
            }),
          ],
          label: "What the chapter must do",
        }),
      ],
      title: "Find the Hinge Sentence",
    },
  ],
  thesis:
    "The chapter should shift from observation into argument without losing the intimacy of the original field note.",
  title: "Chapter 04 - The Turn",
  tone: ["Reflective", "Measured", "Literary", "Quietly sharp"],
});

const roughNotesDocument = createDocument(notesFolder.id, {
  sections: [
    {
      id: createId("section"),
      points: [
        createEmptyPoint({
          beats: [
            createEmptyBeat({
              content:
                "voice memo: stop treating structure as outline-only. the structure should stay visible while drafting. maybe sections, points, beats.",
              label: "Voice memo raw",
            }),
          ],
          label: "Imported note",
        }),
      ],
      title: "Imported Transcript",
    },
  ],
  thesis: "Collect rough thinking here before converting it into a tighter structured draft.",
  title: "Voice Memo - March 6",
  tone: ["Raw", "Exploratory", "Fast"],
});

const seedComments: CommentThread[] = [
  {
    anchor: {
      beatIds: essayDocument.sections[1].points[0].beats.slice(1).map((beat) => beat.id),
      end: 151,
      selectedText: "A rewrite without structural awareness tends to smooth language while erasing intent.",
      start: 66,
    },
    createdAt: stampNow(),
    diagnosis: "The contrast is useful, but the sentence lands a little bluntly after the line break.",
    documentId: essayDocument.id,
    id: createId("comment"),
    instruction: "Make this sharper and less abstract.",
    optionCount: 4,
    origin: "user",
    pointId: essayDocument.sections[1].points[0].id,
    sectionId: essayDocument.sections[1].id,
    status: "open",
    suggestionStatus: "ready",
    updatedAt: stampNow(),
  },
];

const seedSuggestions: Suggestion[] = [
  {
    commentId: seedComments[0].id,
    content: "Without structural awareness, AI polishes the sentence and strips the decision out of it.",
    createdAt: stampNow(),
    documentId: essayDocument.id,
    id: createId("suggestion"),
    index: 0,
    label: "Sharper contrast",
    pointId: essayDocument.sections[1].points[0].id,
    rationale: "Tightens the claim and gives the sentence a more specific consequence.",
    sectionId: essayDocument.sections[1].id,
    status: "ready",
  },
  {
    commentId: seedComments[0].id,
    content: "A structure-blind rewrite smooths the language first and quietly deletes the reason the line exists.",
    createdAt: stampNow(),
    documentId: essayDocument.id,
    id: createId("suggestion"),
    index: 1,
    label: "More restrained",
    pointId: essayDocument.sections[1].points[0].id,
    rationale: "Keeps the tone calm while making the warning more concrete.",
    sectionId: essayDocument.sections[1].id,
    status: "ready",
  },
];

export const seedFolders: Folder[] = [essaysFolder, chaptersFolder, notesFolder];

export function createSeedWorkspace(): WorkspaceSnapshot {
  return workspaceSnapshotSchema.parse({
    comments: seedComments,
    documents: [essayDocument, chapterDocument, roughNotesDocument],
    folders: seedFolders,
    settings: {
      autoGenerateSuggestions: true,
      optionsPerComment: 4,
      preferredModel: "openai/gpt-4.1-mini",
    },
    suggestions: seedSuggestions,
    version: 1,
  });
}
