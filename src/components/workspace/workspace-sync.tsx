"use client";

import { useEffect, useMemo, useRef } from "react";

import { useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { useShallow } from "zustand/react/shallow";

import { api } from "../../../convex/_generated/api";
import {
  normalizeWorkspaceSnapshot,
  type WorkspaceSnapshot,
  WORKSPACE_SNAPSHOT_VERSION,
} from "@/lib/domain/schema";
import { useWorkspaceStore } from "@/lib/workspace-store";

function isWorkspaceEmpty(snapshot: WorkspaceSnapshot) {
  return (
    snapshot.folders.length === 0 &&
    snapshot.documents.length === 0 &&
    snapshot.comments.length === 0 &&
    snapshot.suggestions.length === 0
  );
}

export function WorkspaceSync({ convexEnabled }: { convexEnabled: boolean }) {
  const { isLoaded, isSignedIn } = useAuth();
  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const replaceWorkspace = useWorkspaceStore((state) => state.replaceWorkspace);
  const snapshot = useWorkspaceStore(
    useShallow((state) => ({
      comments: state.comments,
      documents: state.documents,
      folders: state.folders,
      settings: state.settings,
      suggestions: state.suggestions,
      version: WORKSPACE_SNAPSHOT_VERSION,
    })),
  );

  const remoteSnapshot = useQuery(
    api.workspace.get,
    convexEnabled && isLoaded && isSignedIn ? {} : "skip",
  );
  const syncWorkspace = useMutation(api.workspace.sync);

  const normalizedRemoteSnapshot = useMemo(
    () =>
      remoteSnapshot
        ? normalizeWorkspaceSnapshot({
            ...remoteSnapshot,
            version: WORKSPACE_SNAPSHOT_VERSION,
          } as WorkspaceSnapshot)
        : undefined,
    [remoteSnapshot],
  );

  const localSnapshot = useMemo(
    () => normalizeWorkspaceSnapshot(snapshot as WorkspaceSnapshot),
    [snapshot],
  );

  const lastAppliedRemoteRef = useRef<string | null>(null);
  const lastSyncedLocalRef = useRef<string | null>(null);
  const initializedFromRemoteRef = useRef(false);

  useEffect(() => {
    if (!convexEnabled || !hydrated || !normalizedRemoteSnapshot) {
      return;
    }

    if (isWorkspaceEmpty(normalizedRemoteSnapshot)) {
      return;
    }

    const remoteFingerprint = JSON.stringify(normalizedRemoteSnapshot);
    const localFingerprint = JSON.stringify(localSnapshot);

    if (
      remoteFingerprint === lastAppliedRemoteRef.current ||
      remoteFingerprint === lastSyncedLocalRef.current
    ) {
      lastAppliedRemoteRef.current = remoteFingerprint;
      return;
    }

    if (localFingerprint === remoteFingerprint) {
      lastAppliedRemoteRef.current = remoteFingerprint;
      initializedFromRemoteRef.current = true;
      return;
    }

    // Only let the remote snapshot hydrate an empty local workspace.
    // After initial bootstrap, keep the current session's local state authoritative
    // so stale query results can't roll back local edits like restore/delete.
    if (!initializedFromRemoteRef.current && isWorkspaceEmpty(localSnapshot)) {
      replaceWorkspace(normalizedRemoteSnapshot);
      lastAppliedRemoteRef.current = remoteFingerprint;
      initializedFromRemoteRef.current = true;
      return;
    }

    initializedFromRemoteRef.current = true;
    lastAppliedRemoteRef.current = remoteFingerprint;
  }, [convexEnabled, hydrated, localSnapshot, normalizedRemoteSnapshot, replaceWorkspace]);

  useEffect(() => {
    if (!convexEnabled || !hydrated || !isLoaded || !isSignedIn || normalizedRemoteSnapshot === undefined) {
      return;
    }

    const localFingerprint = JSON.stringify(localSnapshot);

    if (
      localFingerprint === lastAppliedRemoteRef.current ||
      localFingerprint === lastSyncedLocalRef.current
    ) {
      return;
    }

    const timeout = window.setTimeout(() => {
      void syncWorkspace({ snapshot: localSnapshot }).then(() => {
        lastSyncedLocalRef.current = localFingerprint;
      });
    }, 500);

    return () => window.clearTimeout(timeout);
  }, [convexEnabled, hydrated, isLoaded, isSignedIn, localSnapshot, normalizedRemoteSnapshot, syncWorkspace]);

  return null;
}
