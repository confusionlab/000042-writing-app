"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { FileText, FolderOpen, Plus, Sparkles } from "lucide-react";

import { WorkspaceAuthControls } from "@/components/workspace/auth-controls";
import { RequireSignIn } from "@/components/workspace/require-sign-in";
import { WorkspaceSync } from "@/components/workspace/workspace-sync";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { type AppServiceStatus } from "@/lib/service-status";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { cn, formatTimestamp } from "@/lib/utils";

type OrganizationShellProps = {
  activeFolderId?: string;
  serviceStatus: AppServiceStatus;
};

export function OrganizationShell({
  activeFolderId,
  serviceStatus,
}: OrganizationShellProps) {
  const router = useRouter();
  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const folders = useWorkspaceStore((state) => state.folders);
  const documents = useWorkspaceStore((state) => state.documents);
  const createFolder = useWorkspaceStore((state) => state.createFolder);
  const createDocument = useWorkspaceStore((state) => state.createDocument);

  const selectedFolder = useMemo(
    () => folders.find((folder) => folder.id === activeFolderId) ?? folders[0] ?? null,
    [activeFolderId, folders],
  );
  const documentsInFolder = useMemo(
    () =>
      selectedFolder
        ? documents.filter((document) => document.folderId === selectedFolder.id)
        : documents,
    [documents, selectedFolder],
  );

  useEffect(() => {
    if (!hydrated || !selectedFolder) {
      return;
    }

    if (selectedFolder.id !== activeFolderId) {
      router.replace(`/app/folders/${selectedFolder.id}`);
    }
  }, [activeFolderId, hydrated, router, selectedFolder]);

  if (!hydrated || !selectedFolder) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8">
          <Pill tone="sage">Loading workspace</Pill>
        </div>
      </main>
    );
  }

  const createNewFolder = () => {
    const folderId = createFolder(`New folder ${folders.length + 1}`);
    router.push(`/app/folders/${folderId}`);
  };

  const createNewDraft = () => {
    const newDocumentId = createDocument(selectedFolder.id, {
      title: `Untitled draft ${documentsInFolder.length + 1}`,
    });
    router.push(`/app/folders/${selectedFolder.id}/documents/${newDocumentId}`);
  };

  return (
    <RequireSignIn clerkEnabled={serviceStatus.clerk}>
      <WorkspaceSync convexEnabled={serviceStatus.convex} />
      <main className="min-h-screen bg-paper text-ink">
      <section className="border-b border-line bg-paper-2">
        <div className="mx-auto flex min-h-[34vh] w-full max-w-[1500px] flex-col justify-between gap-10 px-6 py-8 lg:px-10">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-4xl space-y-5">
              <Pill tone="sage">Organization</Pill>
              <h1 className="font-serif text-6xl leading-[0.92] tracking-[-0.05em] sm:text-7xl">
                The room around the draft.
              </h1>
              <p className="max-w-2xl text-base leading-8 text-muted sm:text-lg">
                Folders, drafts, and editorial context live here. Opening a document drops you into a quieter screen
                where only the writing stays visible.
              </p>
            </div>

            <div className="flex flex-col items-start gap-3 lg:items-end">
              <div className="flex flex-wrap gap-2">
                <Pill tone={serviceStatus.clerk ? "sage" : "muted"}>
                  {serviceStatus.clerk ? "Auth ready" : "Auth off"}
                </Pill>
                <Pill tone={serviceStatus.convex ? "sage" : "muted"}>
                  {serviceStatus.convex ? "Convex live" : "Local workspace"}
                </Pill>
                <Pill tone={serviceStatus.ai ? "rose" : "muted"}>
                  {serviceStatus.ai ? "OpenRouter live" : "AI off"}
                </Pill>
              </div>
              <WorkspaceAuthControls clerkEnabled={serviceStatus.clerk} />
              <Link href="/">
                <Button variant="ghost">Home</Button>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button className="gap-2" onClick={createNewDraft} type="button" variant="ink">
              <Plus className="size-4" />
              New draft
            </Button>
            <Button className="gap-2" onClick={createNewFolder} type="button">
              <FolderOpen className="size-4" />
              New folder
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-[1500px] gap-6 px-6 py-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:px-10">
        <aside className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Folders</div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">{folders.length} total</div>
          </div>

          <div className="space-y-3">
            {folders.map((folder) => (
              <button
                key={folder.id}
                className={cn(
                  "block w-full border p-4 text-left transition",
                  folder.id === selectedFolder.id
                    ? "border-ink bg-paper text-ink"
                    : "border-line bg-paper-2 text-muted hover:bg-paper",
                )}
                onClick={() => router.push(`/app/folders/${folder.id}`)}
                type="button"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <FolderOpen className="size-4" />
                    <div className="font-medium">{folder.name}</div>
                  </div>
                  <div className="text-[11px] uppercase tracking-[0.16em]">
                    {documents.filter((document) => document.folderId === folder.id).length}
                  </div>
                </div>
                {folder.description ? (
                  <div className="mt-3 text-sm leading-7">{folder.description}</div>
                ) : null}
              </button>
            ))}
          </div>
        </aside>

        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4 border border-line bg-paper p-6">
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                <Sparkles className="size-4" />
                Selected folder
              </div>
              <h2 className="font-serif text-4xl tracking-[-0.04em]">{selectedFolder.name}</h2>
              <p className="max-w-2xl text-sm leading-7 text-muted">
                {selectedFolder.description || "A place to collect related drafts and keep the structure legible."}
              </p>
            </div>
            <Button onClick={createNewDraft} type="button" variant="ink">
              Create draft here
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {documentsInFolder.map((document) => (
              <button
                key={document.id}
                className="group flex h-full flex-col justify-between border border-line bg-paper p-5 text-left transition hover:-translate-y-0.5 hover:border-ink"
                onClick={() => router.push(`/app/folders/${document.folderId}/documents/${document.id}`)}
                type="button"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                    <FileText className="size-4" />
                    Draft
                  </div>
                  <div className="font-serif text-3xl leading-tight tracking-[-0.03em]">
                    {document.title}
                  </div>
                  <div className="line-clamp-3 text-sm leading-7 text-muted">
                    {document.thesis || "No thesis yet. Open the draft to define the argument and start shaping it."}
                  </div>
                </div>

                <div className="mt-8 flex items-center justify-between gap-4 text-[11px] uppercase tracking-[0.16em] text-muted">
                  <span>Updated {formatTimestamp(document.updatedAt)}</span>
                  <span className="group-hover:text-ink">Open draft</span>
                </div>
              </button>
            ))}
          </div>

          {documentsInFolder.length === 0 ? (
            <div className="border border-dashed border-line bg-paper-2 p-8 text-sm leading-7 text-muted">
              This folder is empty. Create a draft here and the editor will open in focus mode.
            </div>
          ) : null}
        </div>
      </section>
      </main>
    </RequireSignIn>
  );
}
