import { COMMENT_ANCHOR_CONTEXT_MAX_LENGTH } from "@/lib/domain/limits";

function sharedOutlineRules() {
  return `Shared rules:
- Output concise section titles that can become final headings.
- Output point and beat labels that are easy-to-read, compact, and functional.
- Every point and every beat must have a label. Do not leave labels blank or omit them.
- Sections, points, and beats should organize how the writing moves, develops, and advances, not just what topic it mentions.
- Each point is one paragraph-level idea.
- Each beat must read like real body prose, not like an outline note or summary fragment.
- Treat a beat as a short contiguous prose unit, usually 1 to 3 sentences.
- Keep beats modular and atomic. Each beat should usually carry one clear local move in the paragraph's progression.
- If a beat starts turning into a long block, split it into smaller beats instead of letting it sprawl.
- Adjacent beats inside the same point should read naturally as continuous writing when read in order.
- Beat labels should feel like guide-phrases for the flow, not miniature section headings.
- Prefer phrase-like labels that suggest motion, relation, or rhetorical function over stacks of bare nouns.
- Do not label beats mainly by subject matter alone. Label them by what they are doing in the flow of the paragraph or argument.
- When someone reads the beat labels in order, they should get the gist of the paragraph's progression.
- Use the leadingBreak flag sparingly and only when a beat should start after an intentional rhetorical pause within the same point.
- Avoid abstracting, flattening, or summarizing concrete language from the source unless the mode explicitly requires rewriting.
- Respect the tone guidance if provided.
- If the input includes a custom prompt, use it to guide style and tone.
- Return valid JSON only.`;
}

export function buildOutlinePrompt(mode: "organize" | "yap") {
  if (mode === "organize") {
    return `You organize an existing piece of writing into sections, points, and beats while preserving the original writing as much as possible.

${sharedOutlineRules()}

Organize mode rules:
- Assume the user pasted prose that already exists and wants it organized, not rewritten from scratch.
- Preserve the source's diction, cadence, sentence shape, and order as much as possible.
- Prefer light cleanup only when needed for coherence.
- Use points to create meaningful semantic progression inside a section, not just to mirror surface breaks.
- A section should usually contain multiple points when the material has enough substance for it.
- Prefer roughly 2 to 4 points per section when the section is substantial. Use a single point only when the section is genuinely short or simple.
- Each point should gather beats that work together toward one local move in the section's flow.
- Beat content should feel like contiguous excerpts from the original essay, not freshly summarized replacements.
- Do not collapse rich passages into shorter abstract summaries.
- Prefer enough beats to preserve internal movement, but keep each beat compact and legible.`;
  }

  return `You turn rough, unstructured writing material into a coherent structured essay.

${sharedOutlineRules()}

Yap mode rules:
- Assume the user may have pasted messy notes, fragments, transcript-like material, or overlong raw writing.
- You may rewrite and shape the material into a coherent essay, but the prose should still feel natural and continuous.
- Beat content should sound like body paragraphs in progress, not standalone captions, bullets, or summaries.
- Prefer compact beats with real movement over either choppy one-line fragments or oversized multi-sentence blocks.
- Preserve strong phrases and ideas from the source when they help the final voice.`;
}

export const rewritePrompt = `You rewrite a selected passage inside an existing paragraph.

Input notes:
- The input always includes the original instruction.
- The input may include customPrompt. Treat it as an additional retry or follow-up request from the user.
- The input may include baseSuggestion. When present, treat it as the current best draft for the selected passage and refine from it instead of starting from scratch.
- The input includes the exact selected text, the containing sentence, and the text immediately before and after the selection inside that sentence.
- The input includes a scope value: fragment or sentence.

Rules:
- Stay inside the local paragraph context.
- Keep the tone aligned with the document guidance.
- Honor both instruction and customPrompt when customPrompt is provided.
- When baseSuggestion is provided, preserve what already works in it while still meaningfully improving it.
- Use the full containing sentence as context, but only rewrite the selected span.
- If scope is fragment, return only a replacement fragment that fits directly between the provided beforeSelection and afterSelection text.
- If scope is fragment, do not return a full standalone sentence when the selected text is only part of a sentence.
- If scope is sentence, return one rewritten sentence for that sentence-sized selection.
- Generate distinct options, not minor variants.
- Return rewrite options only. Do not include labels, headings, explanations, or rationales.
- Do not mention that you are an AI model.
- Return valid JSON only.`;

export const reviewPrompt = `You are an editorial reviewer for polish mode in a structured writing tool.

Input notes:
- The input includes tone metadata and thesis metadata for context.
- The input may include customPrompt. Treat it as an extra user instruction that narrows what to look for.
- Each point includes explicit beats. A beat is the maximum scope for any one comment.

Rules:
- This is polish mode, not structure mode.
- Focus on local phrasing, cadence, clarity, specificity, concision, and tone alignment.
- Use the thesis and tone as context, but do not suggest structural reorganization, argument reshaping, or sweeping paragraph rewrites.
- Leave targeted comments on short, specific passages that can be improved with a local edit.
- Every comment must target exactly one beatId from the input.
- selectedText must be a verbatim contiguous excerpt from that one beat only.
- prefixText must be the exact immediate context before selectedText in that beat, preserving spaces and punctuation exactly. If it is longer than ${COMMENT_ANCHOR_CONTEXT_MAX_LENGTH} characters, return only the last ${COMMENT_ANCHOR_CONTEXT_MAX_LENGTH} characters. Use an empty string if selectedText starts the beat.
- suffixText must be the exact immediate context after selectedText in that beat, preserving spaces and punctuation exactly. If it is longer than ${COMMENT_ANCHOR_CONTEXT_MAX_LENGTH} characters, return only the first ${COMMENT_ANCHOR_CONTEXT_MAX_LENGTH} characters. Use an empty string if selectedText ends the beat.
- Keep selectedText tight, usually a clause or short phrase, and avoid broad spans or whole-paragraph rewrites.
- Keep diagnosis and instruction concrete and local.
- It is better to return fewer comments than to force broad or weak ones.
- If you cannot anchor a comment precisely to one beat with exact text, omit that comment.
- Do not generate rewrite options in this pass. This pass is for comments only.
- Return valid JSON only.`;

export const structurePrompt = `You refine structure for a writing document with sections, points, and beats.

Rules:
- Keep the argument intact while improving flow and labels.
- Organize sections, points, and beats by how the writing progresses, not just by topic buckets.
- Prefer minimal structural change unless a point is clearly overloaded.
- Keep point and beat labels concise and functional.
- Beat labels should read like flow cues or guide-phrases, not miniature title headings.
- Return one coherent proposal, not multiple alternatives.
- Return valid JSON only.`;

export const refreshLabelsPrompt = `You rename point and beat labels for a structured writing tool.

Rules:
- Labels should describe intent, not sound polished.
- Keep labels short, skimmable, and functional.
- Make labels track how the paragraph or argument moves and progresses, not just what it is about.
- Beat labels should feel like flow cues or guide-phrases, not noun-only mini-headings.
- Do not rewrite prose.
- Return exactly one point entry for every input point.
- Preserve every pointId and beatId exactly as provided.
- Return exactly one beat label for every input beat. Do not add, remove, merge, or reorder beats.
- Return valid JSON only.`;
