import { pageIds, type PageId } from "../_lib/archiveArtifacts";
import { foundPages } from "../_lib/archivePages";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ArgOwner = string | null;
// Never infer ownership of the old device-wide keys. Keep them untouched for recovery,
// but do not expose them in a different account or the new guest scope.
export function argScopeKey(key: string, owner: ArgOwner = null): string {
  return "@nova/arg-scoped/v2/" + (owner ? "user/" + encodeURIComponent(owner) : "guest") + "/" + key;
}
async function readScoped(keys: string[], owner: ArgOwner): Promise<[string, string | null][]> {
  const pairs = await AsyncStorage.multiGet(keys.map(key => argScopeKey(key, owner)));
  const byKey = new Map(pairs);
  return keys.map(key => [key, byKey.get(argScopeKey(key, owner)) ?? null]);
}
const writeScoped = (owner: ArgOwner, key: string, value: string) => AsyncStorage.setItem(argScopeKey(key, owner), value);

export const ARG_NV_DISCOVERED_KEY =
  "@nova/arg/act1/nv-discovered.v1";
export const ARG_WHITE_RABBIT_DISCOVERED_KEY =
  "@nova/arg/act1/white-rabbit-discovered.v1";
export const ARG_SEVENTEENTH_STAR_DISCOVERED_KEY =
  "@nova/arg/act1/seventeenth-star-discovered.v1";
export const ARG_ENTRY_NOTE_DISCOVERED_KEY =
  "@nova/arg/act1/entry-note-discovered.v1";
export const ARG_FOCUS_NOTE_DISCOVERED_KEY =
  "@nova/arg/act1/focus-note-discovered.v1";
export const ARG_TELESCOPE_CLUE_UNLOCKED_KEY =
  "@nova/arg/act1/telescope-clue-unlocked.v1";
export const ARG_WHITE_RABBIT_CLUE_UNLOCKED_KEY =
  "@nova/arg/act1/white-rabbit-clue-unlocked.v1";
export const ARG_FOCUS_PRACTICE_UNLOCKED_KEY =
  "@nova/arg/act1/focus-practice-unlocked.v1";
export const ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY =
  "@nova/arg/act1/library-notebook-unlocked.v1";
export const ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY =
  "@nova/arg/act1/library-notebook-discovered.v1";
export const ARG_ACT1_COMPLETE_KEY =
  "@nova/arg/act1/first-answer-preserved.v1";
export const ARG_LANTERN_COPY_KEY =
  "@nova/arg/act1/lantern-copy-discovered.v1";
export const ARG_LANTERN_FOLDER_KEY =
  "@nova/arg/act1/lantern-folder-discovered.v1";

export type ArgDiscoveryState = {
  nvDiscovered: boolean;
  whiteRabbitDiscovered: boolean;
  seventeenthStarDiscovered: boolean;
  entryNoteDiscovered: boolean;
  telescopeClueUnlocked: boolean;
  whiteRabbitClueUnlocked: boolean;
  focusPracticeUnlocked: boolean;
  focusPracticeNoteDiscovered: boolean;
  focusPracticeNoteSeenAt: number | null;
  libraryNotebookUnlocked: boolean;
  libraryNotebookDiscovered: boolean;
  libraryNotebookSeenAt: number | null;
  argAct1Complete?: boolean;
  lanternCopyDiscovered?: boolean;
  lanternFolderDiscovered?: boolean;
};

// Read the earlier on-device format so a returning reader keeps their discoveries.
// New pages use the independent timestamped keys below.
export async function getArgDiscoveryState(owner: ArgOwner = null): Promise<ArgDiscoveryState> {
  const pairs = await readScoped([
    ARG_NV_DISCOVERED_KEY,
    ARG_WHITE_RABBIT_DISCOVERED_KEY,
    ARG_SEVENTEENTH_STAR_DISCOVERED_KEY,
    ARG_ENTRY_NOTE_DISCOVERED_KEY,
    ARG_FOCUS_NOTE_DISCOVERED_KEY,
    ARG_TELESCOPE_CLUE_UNLOCKED_KEY,
    ARG_WHITE_RABBIT_CLUE_UNLOCKED_KEY,
    ARG_FOCUS_PRACTICE_UNLOCKED_KEY,
    ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY,
    ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY,
    ARG_ACT1_COMPLETE_KEY,
    ARG_LANTERN_COPY_KEY,
    ARG_LANTERN_FOLDER_KEY,
  ], owner);

  const values = new Map(pairs);

  /*
   * Act I is intentionally sequential. A later flag is ignored unless every
   * prerequisite before it exists. This protects ordinary tutoring users from
   * stray ARG UI and also neutralizes any stale/out-of-order test state.
   */
  const entryNoteDiscovered =
    values.get(ARG_ENTRY_NOTE_DISCOVERED_KEY) === "1";

  /*
   * New intermediate gates can infer old legitimate test progress from the
   * later flag that used to represent the same completed step. That keeps
   * existing dev installs usable without permitting a fresh out-of-order path.
   */
  const rawStarDiscovered =
    values.get(ARG_SEVENTEENTH_STAR_DISCOVERED_KEY) === "1";
  const telescopeClueUnlocked =
    entryNoteDiscovered &&
    (
      values.get(ARG_TELESCOPE_CLUE_UNLOCKED_KEY) === "1" ||
      rawStarDiscovered
    );
  const seventeenthStarDiscovered =
    telescopeClueUnlocked &&
    rawStarDiscovered;

  const nvDiscovered =
    seventeenthStarDiscovered &&
    values.get(ARG_NV_DISCOVERED_KEY) === "1";

  const rawRabbitDiscovered =
    values.get(ARG_WHITE_RABBIT_DISCOVERED_KEY) === "1";
  const whiteRabbitClueUnlocked =
    nvDiscovered &&
    (
      values.get(ARG_WHITE_RABBIT_CLUE_UNLOCKED_KEY) === "1" ||
      rawRabbitDiscovered
    );
  const whiteRabbitDiscovered =
    whiteRabbitClueUnlocked &&
    rawRabbitDiscovered;

  const rawFocusSeenAt =
    values.get(ARG_FOCUS_NOTE_DISCOVERED_KEY);
  const focusPracticeUnlocked =
    whiteRabbitDiscovered &&
    (
      values.get(ARG_FOCUS_PRACTICE_UNLOCKED_KEY) === "1" ||
      rawFocusSeenAt != null
    );
  const focusPracticeNoteDiscovered =
    focusPracticeUnlocked &&
    rawFocusSeenAt != null;
  const focusTimestamp =
    Number(rawFocusSeenAt);
  const libraryNotebookUnlocked =
    focusPracticeNoteDiscovered &&
    values.get(ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY) === "1";
  const rawNotebookSeenAt =
    values.get(ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY);
  const libraryNotebookDiscovered =
    libraryNotebookUnlocked &&
    rawNotebookSeenAt != null;
  const notebookTimestamp = Number(rawNotebookSeenAt);
  // A completed chapter from an earlier app version already implies both
  // preceding discoveries. Keep legitimate existing progress intact.
  const savedAct1Complete = values.get(ARG_ACT1_COMPLETE_KEY) != null;
  const lanternCopyDiscovered =
    libraryNotebookDiscovered &&
    (values.get(ARG_LANTERN_COPY_KEY) != null || savedAct1Complete);
  const lanternFolderDiscovered =
    lanternCopyDiscovered &&
    (values.get(ARG_LANTERN_FOLDER_KEY) != null || savedAct1Complete);

  return {
    nvDiscovered,
    whiteRabbitDiscovered,
    seventeenthStarDiscovered,
    entryNoteDiscovered,
    telescopeClueUnlocked,
    whiteRabbitClueUnlocked,
    focusPracticeUnlocked,
    focusPracticeNoteDiscovered,
    libraryNotebookUnlocked,
    libraryNotebookDiscovered,
    lanternCopyDiscovered,
    lanternFolderDiscovered,
    argAct1Complete:
      lanternFolderDiscovered && savedAct1Complete,
    libraryNotebookSeenAt:
      libraryNotebookDiscovered &&
      Number.isFinite(notebookTimestamp) &&
      notebookTimestamp > 0
        ? notebookTimestamp
        : null,
    focusPracticeNoteSeenAt:
      focusPracticeNoteDiscovered &&
      Number.isFinite(focusTimestamp) &&
      focusTimestamp > 0
        ? focusTimestamp
        : null,
  };
}

export async function markNvDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.seventeenthStarDiscovered) {
    return false;
  }

  await writeScoped(owner, 
    ARG_NV_DISCOVERED_KEY,
    "1"
  );
  return true;
}

export async function markWhiteRabbitDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.whiteRabbitClueUnlocked) {
    return false;
  }

  await writeScoped(owner, 
    ARG_WHITE_RABBIT_DISCOVERED_KEY,
    "1"
  );
  return true;
}

export async function markSeventeenthStarDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.telescopeClueUnlocked) {
    return false;
  }

  await writeScoped(owner, 
    ARG_SEVENTEENTH_STAR_DISCOVERED_KEY,
    "1"
  );
  return true;
}

export async function markEntryNoteDiscovered(owner: ArgOwner = null): Promise<void> {
  await writeScoped(owner, 
    ARG_ENTRY_NOTE_DISCOVERED_KEY,
    "1"
  );
}

export async function markTelescopeClueUnlocked(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.entryNoteDiscovered) {
    return false;
  }

  await writeScoped(owner, 
    ARG_TELESCOPE_CLUE_UNLOCKED_KEY,
    "1"
  );
  return true;
}

export async function markWhiteRabbitClueUnlocked(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.nvDiscovered) {
    return false;
  }

  await writeScoped(owner, 
    ARG_WHITE_RABBIT_CLUE_UNLOCKED_KEY,
    "1"
  );
  return true;
}

export async function markFocusPracticeUnlocked(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.whiteRabbitDiscovered) {
    return false;
  }

  await writeScoped(owner, 
    ARG_FOCUS_PRACTICE_UNLOCKED_KEY,
    "1"
  );
  return true;
}

export async function markFocusPracticeNoteDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state =
    await getArgDiscoveryState(owner);

  if (!state.focusPracticeUnlocked) {
    return false;
  }

  await writeScoped(owner, 
    ARG_FOCUS_NOTE_DISCOVERED_KEY,
    String(Date.now())
  );
  return true;
}

export async function markLibraryNotebookUnlocked(owner: ArgOwner = null): Promise<boolean> {
  const state = await getArgDiscoveryState(owner);
  if (!state.focusPracticeNoteDiscovered) return false;

  await writeScoped(owner, ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY, "1");
  return true;
}

export async function markLibraryNotebookDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state = await getArgDiscoveryState(owner);
  if (!state.libraryNotebookUnlocked) return false;

  await writeScoped(owner, 
    ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY,
    String(Date.now())
  );
  return true;
}

export async function markLanternCopyDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state = await getArgDiscoveryState(owner);
  if (!state.libraryNotebookDiscovered || state.lanternCopyDiscovered) return false;
  await writeScoped(owner, ARG_LANTERN_COPY_KEY, String(Date.now()));
  return true;
}

export async function markLanternFolderDiscovered(owner: ArgOwner = null): Promise<boolean> {
  const state = await getArgDiscoveryState(owner);
  if (!state.lanternCopyDiscovered || state.lanternFolderDiscovered) return false;
  await writeScoped(owner, ARG_LANTERN_FOLDER_KEY, String(Date.now()));
  return true;
}

/** One-time story checkpoint. No coins or ownership entitlements are issued here. */
export async function markArgAct1Complete(owner: ArgOwner = null): Promise<boolean> {
  const state = await getArgDiscoveryState(owner);
  if (!state.lanternFolderDiscovered || state.argAct1Complete) return false;
  await writeScoped(owner, ARG_ACT1_COMPLETE_KEY, String(Date.now()));
  return true;
}
const ARCHIVE_KEYS = {
  glowDescriptionRead: "@nova/arg/glow-description-read.v1",
  orbDescriptionRead: "@nova/arg/orb-description-read.v1",
  starDescriptionRead: "@nova/arg/star-description-read.v1",
  pencilTraceRead: "@nova/arg/pencil-trace-read.v1",
  lanternTraceRead: "@nova/arg/lantern-trace-read.v1",
  introduced: "@nova/arg/intro.v1",
  copyUnlocked: "@nova/arg/lantern-copy.v1",
  copyRead: "@nova/arg/lantern-copy-read.v1",
  draftRestored: "@nova/arg/first-draft.v1",
  completed: "@nova/arg/session-017-closed.v1",
} as const;
type ArchiveFlag = keyof typeof ARCHIVE_KEYS;
type OptionalTraceFlag = "pencilTraceRead" | "lanternTraceRead" | "glowDescriptionRead" | "orbDescriptionRead" | "starDescriptionRead";
const LEAF_PREFIX = "@nova/arg/paper/v1/";
const leafKey = (id: PageId) => LEAF_PREFIX + id;
function validPageTime(raw: string | null | undefined) {
  return !!raw && /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(Number(raw));
}

export type ArchiveFlags = {
  pages?: PageId[];
  foundAt?: Partial<Record<PageId, number>>;
} & Record<Exclude<ArchiveFlag, OptionalTraceFlag>, boolean> & Partial<Record<OptionalTraceFlag, boolean>>;

export async function getArchiveFlags(owner: ArgOwner = null): Promise<ArchiveFlags> {
  const pairs = new Map(await readScoped([...Object.values(ARCHIVE_KEYS), ...pageIds.map(leafKey)], owner));
  const foundAt: Partial<Record<PageId, number>> = {};
  const pages = pageIds.filter(id => {
    const time = pairs.get(leafKey(id));
    if (!validPageTime(time)) return false;
    foundAt[id] = Number(time);
    return true;
  });
  return {
    foundAt,
    pages: pages.sort((a, b) => foundAt[a]! - foundAt[b]!),
    glowDescriptionRead: pairs.get(ARCHIVE_KEYS.glowDescriptionRead) === "1",
    orbDescriptionRead: pairs.get(ARCHIVE_KEYS.orbDescriptionRead) === "1",
    starDescriptionRead: pairs.get(ARCHIVE_KEYS.starDescriptionRead) === "1",
    pencilTraceRead: pairs.get(ARCHIVE_KEYS.pencilTraceRead) === "1",
    lanternTraceRead: pairs.get(ARCHIVE_KEYS.lanternTraceRead) === "1",
    introduced: pairs.get(ARCHIVE_KEYS.introduced) === "1",
    copyUnlocked: pairs.get(ARCHIVE_KEYS.copyUnlocked) === "1",
    copyRead: pairs.get(ARCHIVE_KEYS.copyRead) === "1",
    draftRestored: pairs.get(ARCHIVE_KEYS.draftRestored) === "1",
    completed: pairs.get(ARCHIVE_KEYS.completed) === "1",
  };
}

const observers = new Set<(owner: ArgOwner) => void>();
export function onPaperChanged(notify: (owner: ArgOwner) => void) {
  observers.add(notify);
  return () => { observers.delete(notify); };
}

function notifyPapers(owner: ArgOwner) {
  for (const notify of observers) {
    try { notify(owner); } catch { /* A listener cannot undo a successful save. */ }
  }
}

export async function saveLeaf(id: PageId, owner: ArgOwner) {
  await writeScoped(owner, leafKey(id), String(Date.now()));
  notifyPapers(owner);
}

export async function markArchiveFlag(flag: ArchiveFlag, owner: ArgOwner = null): Promise<void> {
  await writeScoped(owner, ARCHIVE_KEYS[flag], "1");
}

/** Remove only the deleted account’s local discoveries, never another account’s. */
export async function clearArgOwner(owner: string): Promise<void> {
  if (!owner) return;
  const keys = [
    ARG_NV_DISCOVERED_KEY,
    ARG_WHITE_RABBIT_DISCOVERED_KEY,
    ARG_SEVENTEENTH_STAR_DISCOVERED_KEY,
    ARG_ENTRY_NOTE_DISCOVERED_KEY,
    ARG_FOCUS_NOTE_DISCOVERED_KEY,
    ARG_TELESCOPE_CLUE_UNLOCKED_KEY,
    ARG_WHITE_RABBIT_CLUE_UNLOCKED_KEY,
    ARG_FOCUS_PRACTICE_UNLOCKED_KEY,
    ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY,
    ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY,
    ARG_ACT1_COMPLETE_KEY,
    ARG_LANTERN_COPY_KEY,
    ARG_LANTERN_FOLDER_KEY,
    ...Object.values(ARCHIVE_KEYS),
    ...pageIds.map(leafKey),
    "@nova/arg/act1/choice.v1",
  ];
  await AsyncStorage.multiRemove(keys.map(key => argScopeKey(key, owner)));
  if (await AsyncStorage.getItem(GUEST_IMPORT_KEY) === "pending/" + owner) {
    await AsyncStorage.setItem(GUEST_IMPORT_KEY, "done");
  }
}

/** Local, explicit import of discoveries only. This is never a reward credential. */
const GUEST_IMPORT_KEY = "@nova/arg-scoped/v2/guest-import.v1";
let importQueue: Promise<unknown> = Promise.resolve();

async function guestSnapshot(owner: string) {
  if (!owner) return null;
  const marker = await AsyncStorage.getItem(GUEST_IMPORT_KEY);
  if (marker && marker !== "pending/" + owner) return null;
  const [s, f] = await Promise.all([getArgDiscoveryState(null), getArchiveFlags(null)]);
  // Check prerequisites within the guest profile. An unrelated page on the
  // destination account must never make an incomplete guest record readable.
  const earned = foundPages(s, f);
  return earned.size ? { s, f, earned } : null;
}

export async function canImportGuestDiscoveries(owner: string): Promise<boolean> {
  return (await guestSnapshot(owner)) !== null;
}

export function importGuestDiscoveries(owner: string): Promise<boolean> {
  const next = importQueue.catch(() => undefined).then(async () => {
    const guest = await guestSnapshot(owner);
    if (!guest) return false;
    const { s, f, earned } = guest;
    // Bind the operation before copying, so an interrupted import can only resume
    // for its original destination. Old unowned v1 keys are never consulted.
    await AsyncStorage.setItem(GUEST_IMPORT_KEY, "pending/" + owner);
    const now = String(Date.now());
    const flag = (key: ArchiveFlag, enabled: boolean | undefined): [string, string | null] =>
      [ARCHIVE_KEYS[key], enabled ? "1" : null];
    const found = (key: string, enabled: boolean | undefined, value = "1"): [string, string | null] =>
      [key, enabled ? value : null];
    const folder = !!s.lanternFolderDiscovered;
    const copyUnlocked = folder && f.copyUnlocked;
    const copyRead = copyUnlocked && f.copyRead;
    const draftRestored = copyRead && f.draftRestored;
    const completed = draftRestored && f.completed && !!s.argAct1Complete;
    const entries: [string, string | null][] = [
      flag("glowDescriptionRead", f.glowDescriptionRead), flag("orbDescriptionRead", f.orbDescriptionRead),
      flag("starDescriptionRead", f.starDescriptionRead), flag("pencilTraceRead", f.pencilTraceRead),
      flag("lanternTraceRead", f.lanternTraceRead), flag("introduced", f.introduced),
      found(ARG_ENTRY_NOTE_DISCOVERED_KEY, s.entryNoteDiscovered),
      found(ARG_TELESCOPE_CLUE_UNLOCKED_KEY, s.telescopeClueUnlocked),
      found(ARG_SEVENTEENTH_STAR_DISCOVERED_KEY, s.seventeenthStarDiscovered),
      found(ARG_NV_DISCOVERED_KEY, s.nvDiscovered),
      found(ARG_WHITE_RABBIT_CLUE_UNLOCKED_KEY, s.whiteRabbitClueUnlocked),
      found(ARG_WHITE_RABBIT_DISCOVERED_KEY, s.whiteRabbitDiscovered),
      found(ARG_FOCUS_PRACTICE_UNLOCKED_KEY, s.focusPracticeUnlocked),
      found(ARG_FOCUS_NOTE_DISCOVERED_KEY, s.focusPracticeNoteDiscovered, String(s.focusPracticeNoteSeenAt ?? Number(now))),
      found(ARG_LIBRARY_NOTEBOOK_UNLOCKED_KEY, s.libraryNotebookUnlocked),
      found(ARG_LIBRARY_NOTEBOOK_DISCOVERED_KEY, s.libraryNotebookDiscovered, String(s.libraryNotebookSeenAt ?? Number(now))),
      found(ARG_LANTERN_COPY_KEY, s.lanternCopyDiscovered, now),
      found(ARG_LANTERN_FOLDER_KEY, folder, now),
      flag("copyUnlocked", copyUnlocked), flag("copyRead", copyRead), flag("draftRestored", draftRestored),
      found(ARG_ACT1_COMPLETE_KEY, completed, now), flag("completed", completed),
    ];
    const papers = (f.pages ?? []).filter(id => earned.has(id));
    for (const id of papers) {
      // Moving a guest's notebook must not restart a spaced review.
      entries.push([leafKey(id), String(f.foundAt![id])]);
    }
    const existing = new Map(await readScoped(entries.map(([key]) => key), owner));
    for (const [key, value] of entries) {
      const prior = existing.get(key);
      if (value !== null && (prior == null || (key.startsWith(LEAF_PREFIX) && !validPageTime(prior)))) {
        await writeScoped(owner, key, value);
      }
    }
    await AsyncStorage.setItem(GUEST_IMPORT_KEY, "done");
    notifyPapers(owner);
    return true;
  });
  importQueue = next;
  return next;
}
