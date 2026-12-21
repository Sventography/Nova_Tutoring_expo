import type { PageId } from "./archiveArtifacts";
import { canFind, foundPages } from "./archivePages";
import { getArchiveFlags, getArgDiscoveryState, saveLeaf, type ArgOwner } from "../utils/argState";

export type { PageId };
export { canFind, foundPages };
export { onPaperChanged } from "../utils/argState";

export async function readPages(owner: ArgOwner) {
  const [s, f] = await Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]);
  return foundPages(s, f);
}

export type PaperStatus = "hidden" | "found" | "ready";

export async function paperStatus(id: PageId, owner: ArgOwner): Promise<PaperStatus> {
  const [state, flags] = await Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]);
  const found = foundPages(state, flags);
  if (found.has(id)) return "found";
  if (!canFind(id, found)) return "hidden";
  return "ready";
}

async function discover(id: PageId, owner: ArgOwner) {
  const status = await paperStatus(id, owner);
  if (status === "found") return true;
  if (status !== "ready") return false;
  await saveLeaf(id, owner);
  return true;
}

// Repeated taps share just the pending operation. A retry or reopen always
// checks current storage, including changes made by import or account deletion.
const pending = new Map<ArgOwner, Map<PageId, Promise<boolean>>>();
export function findPage(id: PageId, owner: ArgOwner): Promise<boolean> {
  const requests = pending.get(owner) ?? new Map<PageId, Promise<boolean>>();
  const current = requests.get(id);
  if (current) return current;

  const request = discover(id, owner).finally(() => {
    requests.delete(id);
    if (!requests.size) pending.delete(owner);
  });
  requests.set(id, request);
  pending.set(owner, requests);
  return request;
}
