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

async function discover(id: PageId, owner: ArgOwner) {
  const found = await readPages(owner);
  if (!canFind(id, found)) return false;
  if (!found.has(id)) await saveLeaf(id, owner);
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
