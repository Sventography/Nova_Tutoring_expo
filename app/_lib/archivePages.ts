import type { PageId } from "./archiveArtifacts";
import type { ArchiveFlags, ArgDiscoveryState } from "../utils/argState";

// Reading a page reveals a mark elsewhere. There is no next-page action.
// Keep each prerequisite before its dependents for the single pass below.
const needs: Record<PageId, PageId[]> = {
  garden: [], lantern: [], glow: [], orb: [], star: [],
  glint: ["lantern"], light: [],
  tag: ["garden", "lantern"], chart: ["tag"], signature: ["chart"],
  rabbit: ["signature"], card: ["rabbit"], bookmark: ["card"],
  recent: ["bookmark"], margin: ["recent"], notebook: ["margin"],
  pencil: ["notebook"], opening: ["notebook", "glow", "orb", "star"],
  contact: ["opening"], relay: ["opening"], draft: ["contact", "relay"],
  return: ["draft"], log: ["return"], promise: ["log"], session: ["promise"],
  earth: ["garden"], imprint: ["chart"], seam: ["rabbit"], nine: ["card"],
  missing: ["margin"], doubt: ["notebook"], lights: ["notebook"], fragment: ["opening"], origin: ["notebook"],
  thimble: ["rabbit"], pause: ["thimble"], kitchen: ["card"], ribbon: ["margin"], ticket: ["notebook"], after: ["session"],
};
const pageOrder = Object.keys(needs) as PageId[];

export function canFind(id: PageId, found: ReadonlySet<PageId>) {
  if (found.has(id)) return true;
  if (id === "light") return found.has("glow") || found.has("orb") || found.has("star");
  return needs[id].every(key => found.has(key));
}

// Older installations used separate discovery and unlock flags. Preserve earned
// documents, without treating the old chat introduction as solving the acrostic.
export function foundPages(s: ArgDiscoveryState, f: ArchiveFlags): Set<PageId> {
  const found = new Set<PageId>();
  if (f.glowDescriptionRead) found.add("glow");
  if (f.orbDescriptionRead) found.add("orb");
  if (f.starDescriptionRead) found.add("star");
  if (f.lanternTraceRead) found.add("lantern");
  if (f.pencilTraceRead) found.add("pencil");
  if (s.entryNoteDiscovered) {
    found.add("garden");
    if (s.seventeenthStarDiscovered) found.add("chart");
    if (s.nvDiscovered) found.add("signature");
    if (s.whiteRabbitDiscovered) found.add("rabbit");
    if (s.focusPracticeNoteDiscovered) found.add("margin");
    if (s.libraryNotebookDiscovered) {
      found.add("notebook");
      if (s.lanternFolderDiscovered && f.copyUnlocked) {
        found.add("opening");
        if (f.copyRead) {
          found.add("contact");
          found.add("relay");
          if (f.draftRestored) {
            found.add("draft");
            if (f.completed && s.argAct1Complete) {
              // Players who finished the earlier Chapter 1 path still receive
              // the later papers that hunt now keeps in Journal → Clues.
              for (const id of [
                "lantern", "tag", "card", "bookmark", "recent",
                "return", "log", "promise",
              ] as PageId[]) found.add(id);
              found.add("session");
            }
          }
        }
      }
    }
  }
  // A partial import may write records out of order. Resolve prerequisites
  // before rendering any of them, then preserve the reader's discovery order.
  const saved = new Set(f.pages ?? []);
  const eligible = new Set(found);
  for (const id of pageOrder) {
    if (saved.has(id) && canFind(id, eligible)) eligible.add(id);
  }
  for (const id of saved) if (eligible.has(id)) found.add(id);
  return found;
}
