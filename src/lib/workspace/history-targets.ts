export const WORKSPACE_HISTORY_ATTR = "data-workspace-history";
export const HISTORY_TARGET_ATTR = "data-history-target";

export function isEditableElement(element: HTMLElement) {
  return (
    element.isContentEditable ||
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      !["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(
        element.type,
      ))
  );
}

export function createStructuredHistoryTarget(role: string | undefined, id: string | undefined) {
  if (!role || !id) {
    return undefined;
  }

  return `${role}:${id}`;
}

export function getTrackedHistoryAttributes(target: string | undefined): Record<string, string> {
  if (!target) {
    return {};
  }

  return {
    [HISTORY_TARGET_ATTR]: target,
    [WORKSPACE_HISTORY_ATTR]: "tracked",
  };
}

export function isTrackedHistoryTarget(target: EventTarget | null) {
  return target instanceof HTMLElement
    ? target.closest(`[${WORKSPACE_HISTORY_ATTR}="tracked"]`) !== null
    : false;
}

export function resolveHistoryTargetKey(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return null;
  }

  return target.closest<HTMLElement>(`[${HISTORY_TARGET_ATTR}]`)?.dataset.historyTarget ?? null;
}
