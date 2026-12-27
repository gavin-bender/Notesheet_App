import type { WorkspaceLeaf } from 'obsidian';

export const markdownNotesheetLeaves = new WeakSet<WorkspaceLeaf>();

export function refreshLeafHeader(leaf: WorkspaceLeaf): void {
  const headerLeaf: WorkspaceLeaf & { updateHeader?: () => void } = leaf;
  if (typeof headerLeaf.updateHeader === 'function') headerLeaf.updateHeader();
}
