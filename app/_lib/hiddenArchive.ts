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

// Nora's spaced reviews use local calendar dates, not elapsed 24-hour
// periods. Only unread papers are paced. Old flags have no dates and stay
// readable, as do all previously earned pages after a time-zone change.
const reviews: Partial<Record<PageId, [PageId, number]>> = {
  card: ["rabbit", 1],
  contact: ["opening", 2],
  log: ["return", 4],
};

export type PaperStatus = "hidden" | "found" | "ready" | { due: number };

export async function paperStatus(id: PageId, owner: ArgOwner): Promise<PaperStatus> {
  const [state, flags] = await Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]);
  const found = foundPages(state, flags);
  if (found.has(id)) return "found";
  if (!canFind(id, found)) return "hidden";
  const review = reviews[id];
  if (review) {
    const [source, days] = review;
    const start = flags.foundAt?.[source];
    const now = Date.now();
    // A clock correction must never strand a reader behind a future stamp.
    if (start && start <= now) {
      const date = new Date(start);
      date.setDate(date.getDate() + days);
      const due = date.setHours(0, 0, 0, 0);
      if (now < due) return { due };
    }
  }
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
