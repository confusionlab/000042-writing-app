"use client";

import { useEffect, useRef } from "react";

import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";

import { cn } from "@/lib/utils";

type SelectionPayload = {
  end: number;
  overlayLeft: number;
  overlayTop: number;
  pointId: string;
  sectionId: string;
  start: number;
  text: string;
};

type PolishPointEditorProps = {
  className?: string;
  onChange: (nextText: string) => void;
  onSelectionChange: (selection: SelectionPayload | null) => void;
  placeholder?: string;
  pointId: string;
  sectionId: string;
  text: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function textToEditorHtml(text: string) {
  return `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`;
}

export function PolishPointEditor({
  className,
  onChange,
  onSelectionChange,
  placeholder = "Refine the paragraph without breaking the point boundary.",
  pointId,
  sectionId,
  text,
}: PolishPointEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editor = useEditor({
    content: textToEditorHtml(text),
    editorProps: {
      attributes: {
        class: "min-h-28 font-serif text-ink",
        style:
          "font-size: var(--editorial-copy-size); line-height: var(--editorial-copy-line-height);",
      },
    },
    extensions: [
      StarterKit.configure({
        blockquote: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        heading: false,
        horizontalRule: false,
        orderedList: false,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    immediatelyRender: false,
    onSelectionUpdate: ({ editor: activeEditor }) => {
      const { selection } = activeEditor.state;

      if (selection.empty) {
        onSelectionChange(null);
        return;
      }

      const textBeforeStart = activeEditor.state.doc.textBetween(0, selection.from, "\n", "\n");
      const textBeforeEnd = activeEditor.state.doc.textBetween(0, selection.to, "\n", "\n");
      const selectedText = activeEditor.state.doc
        .textBetween(selection.from, selection.to, "\n", "\n")
        .replace(/\s+/g, " ")
        .trim();

      if (!selectedText) {
        onSelectionChange(null);
        return;
      }

      const wrapperRect = containerRef.current?.getBoundingClientRect();
      const domSelection = window.getSelection();
      const rangeRect =
        domSelection && domSelection.rangeCount > 0
          ? domSelection.getRangeAt(0).getBoundingClientRect()
          : null;
      const overlayLeft =
        wrapperRect && rangeRect
          ? Math.max(16, Math.min(rangeRect.left - wrapperRect.left, wrapperRect.width - 272))
          : 16;
      const overlayTop =
        wrapperRect && rangeRect ? rangeRect.bottom - wrapperRect.top + 12 : 16;

      onSelectionChange({
        end: textBeforeEnd.length,
        overlayLeft,
        overlayTop,
        pointId,
        sectionId,
        start: textBeforeStart.length,
        text: selectedText,
      });
    },
    onUpdate: ({ editor: activeEditor }) => {
      const nextText = activeEditor.state.doc.textBetween(
        0,
        activeEditor.state.doc.content.size,
        "\n",
        "\n",
      );
      onChange(nextText);
    },
  });

  useEffect(() => {
    if (!editor) {
      return;
    }

    const currentText = editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n", "\n");

    if (currentText !== text) {
      editor.commands.setContent(textToEditorHtml(text), {
        emitUpdate: false,
      });
    }
  }, [editor, text]);

  useEffect(() => {
    return () => {
      onSelectionChange(null);
    };
  }, [onSelectionChange]);

  return (
    <div ref={containerRef} className={cn("relative bg-transparent px-0 py-4", className)}>
      <EditorContent editor={editor} />
    </div>
  );
}
