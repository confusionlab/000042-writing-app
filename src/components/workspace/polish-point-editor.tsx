"use client";

import { useEffect } from "react";

import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";

import { cn } from "@/lib/utils";

type SelectionPayload = {
  end: number;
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
  const editor = useEditor({
    content: textToEditorHtml(text),
    editorProps: {
      attributes: {
        class: "min-h-28 text-[18px] leading-9 font-serif text-ink",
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

      onSelectionChange({
        end: textBeforeEnd.length,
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
    <div className={cn("border border-line bg-paper px-4 py-4", className)}>
      <EditorContent editor={editor} />
    </div>
  );
}
