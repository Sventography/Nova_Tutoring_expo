import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { clipJournalText, journalStorageKey, journalDraftKey, type JournalScope, type JournalNote } from "./journalModel";

// Older v1 queues have no awaitingRead flag and still need to be sent.
type Pending = { id: string; awaitingRead?: true } & (
  | { op: "save"; note: JournalNote }
  | { op: "delete" }
);
type Store = { notes: JournalNote[]; pending: Pending[] };
export type JournalResult = { notes: JournalNote[]; pending: number; syncFailed: boolean; revision: number };
const queues = new Map<string, Promise<unknown>>();
let revision = 0;
const listeners = new Set<(owner: JournalScope, result: JournalResult) => void>();
function serial<T>(key: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(task);
  queues.set(key, next);
  void next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => undefined);
  return next;
}
async function read(owner: JournalScope): Promise<Store> {
  const raw = await AsyncStorage.getItem(journalStorageKey(owner));
  if (!raw) return { notes: [], pending: [] };
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed.notes) || !Array.isArray(parsed.pending)) throw Error("Journal data is invalid.");
  return parsed;
}
async function write(owner: JournalScope, store: Store) {
  await AsyncStorage.setItem(journalStorageKey(owner), JSON.stringify(store));
  revision += 1;
}
function result(store: Store, syncFailed = false): JournalResult {
  return { notes: store.notes, pending: store.pending.length, syncFailed, revision };
}
function publish(owner: JournalScope, value: JournalResult) {
  for (const listener of listeners) {
    try { listener(owner, value); } catch { /* A listener cannot block a save. */ }
  }
  return value;
}
function finish(owner: JournalScope, store: Store, syncFailed = false) {
  return publish(owner, result(store, syncFailed));
}
export function subscribeJournal(listener: (owner: JournalScope, result: JournalResult) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function durableNote(note: JournalNote): JournalNote {
  const id = clipJournalText(String(note.id || ""), 100);
  if (!id) throw new Error("Journal note is missing an id.");
  return {
    ...note,
    id,
    title: clipJournalText((note.title || "").trim(), 160) || "Untitled note",
    subject: clipJournalText(note.subject || "", 80),
    body: clipJournalText(note.body || "", 60000),
    pinned: Boolean(note.pinned),
  };
}
function toRow(owner: string, note: JournalNote) {
  return { user_id: owner, id: note.id, title: note.title, subject: note.subject, body: note.body,
    pinned: note.pinned, created_at: note.createdAt, updated_at: note.updatedAt };
}
function fromRow(row: any): JournalNote {
  return { id: row.id, title: row.title, subject: row.subject, body: row.body, pinned: row.pinned,
    createdAt: row.created_at, updatedAt: row.updated_at };
}
async function requireJournalOwner(owner: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== owner) throw Error("Journal session changed.");
}
const noteColumns = "id,title,subject,body,pinned,created_at,updated_at";
function sameNote(a: JournalNote, b: JournalNote) {
  return a.id === b.id && a.title === b.title && a.subject === b.subject &&
    a.body === b.body && a.pinned === b.pinned &&
    Date.parse(a.createdAt) === Date.parse(b.createdAt) && Date.parse(a.updatedAt) === Date.parse(b.updatedAt);
}
async function readConfirms(owner: string, change: Pending, listed: JournalNote | undefined) {
  if (!listed) return change.op === "delete";
  if (change.op === "save" && sameNote(change.note, listed)) return true;

  // A conflicting list entry may be stale or may be another device's later write.
  // Verify that row independently. Device edit timestamps cannot order server writes.
  const { data, error } = await supabase.from("journal_notes").select(noteColumns)
    .eq("user_id", owner).eq("id", change.id).maybeSingle();
  if (error) throw error;
  return data !== null && sameNote(fromRow(data), listed);
}
async function reconcile(owner: string, store: Store, remote: Map<string, JournalNote>): Promise<Store> {
  const pending: Pending[] = [];
  for (const change of store.pending) {
    if (!(await readConfirms(owner, change, remote.get(change.id)))) pending.push(change);
  }
  if (!pending.length) return { notes: [...remote.values()], pending };

  // A stale/filtered read can still supply edits and additions for other rows.
  // Keep omitted cached notes until a complete, confirmed read can reconcile deletions.
  // Absence on that same suspect read cannot retire a pending delete either.
  pending.push(...store.pending.filter(change => change.op === "delete" && !remote.has(change.id)));
  const notes = new Map(store.notes.map(note => [note.id, note]));
  for (const [id, note] of remote) notes.set(id, note);
  for (const change of pending) {
    if (change.op === "save") notes.set(change.id, change.note);
    else notes.delete(change.id);
  }
  return { notes: [...notes.values()], pending };
}
async function sync(owner: JournalScope, store: Store): Promise<JournalResult> {
  if (!owner) return result(store);
  try {
    await requireJournalOwner(owner);
    for (const change of store.pending) {
      if (change.awaitingRead) continue;
      const response = change.op === "save"
        ? await supabase.from("journal_notes").upsert(toRow(owner, change.note), { onConflict: "user_id,id" })
        : await supabase.from("journal_notes").delete().eq("user_id", owner).eq("id", change.id);
      if (response.error) throw response.error;
      // A delete can appear to succeed against zero rows after an account switch.
      if (change.op === "delete") await requireJournalOwner(owner);
      const delivered: Pending = { ...change, awaitingRead: true };
      const next = { ...store, pending: store.pending.map(p => p.id === change.id ? delivered : p) };
      await write(owner, next);
      store = next;
    }
    const remote = new Map<string, JournalNote>();
    for (let start = 0; ; start += 200) {
      const { data: rows, error: fetchError } = await supabase.from("journal_notes")
        .select(noteColumns)
        .eq("user_id", owner).order("id").range(start, start + 199);
      if (fetchError) throw fetchError;
      if (!Array.isArray(rows)) throw Error("Journal read returned no page.");
      for (const row of rows) remote.set(row.id, fromRow(row));
      if (rows.length < 200) break;
    }
    const next = await reconcile(owner, store, remote);
    await requireJournalOwner(owner);
    await write(owner, next);
    return finish(owner, next, next.pending.length > 0);
  } catch {
    // Local edits remain durable; never replace them with an empty list on a network error.
    return finish(owner, store, true);
  }
}
export function loadJournalLocal(owner: JournalScope): Promise<JournalResult> {
  return serial(journalStorageKey(owner), async () => result(await read(owner)));
}
export function syncJournal(owner: JournalScope): Promise<JournalResult> {
  return serial(journalStorageKey(owner), async () => sync(owner, await read(owner)));
}
export function saveJournalNote(owner: JournalScope, note: JournalNote, options?: { ifAbsent?: boolean }): Promise<JournalResult & { duplicate: boolean }> {
  return serial(journalStorageKey(owner), async () => {
    const stored = durableNote(note);
    const store = await read(owner);
    if (options?.ifAbsent && store.notes.some(n => n.id === stored.id)) return { ...result(store), duplicate: true };
    const next: Store = { notes: [stored, ...store.notes.filter(n => n.id !== stored.id)],
      pending: owner ? [...store.pending.filter(p => p.id !== stored.id), { id: stored.id, op: "save", note: stored }] : [] };
    await write(owner, next);
    return { ...finish(owner, next), duplicate: false };
  });
}
export async function commitJournalNote(owner: JournalScope, note: JournalNote): Promise<JournalResult> {
  const saved = await saveJournalNote(owner, note);
  if (!owner) return saved;
  return syncJournal(owner);
}
export async function saveJournalCopy(owner: JournalScope, note: JournalNote): Promise<JournalResult & { duplicate: boolean }> {
  const saved = await saveJournalNote(owner, note, { ifAbsent: true });
  if (saved.duplicate || !owner) return saved;
  const synced = await syncJournal(owner);
  return { ...synced, duplicate: false };
}
export function deleteJournalNote(owner: JournalScope, id: string): Promise<JournalResult> {
  return serial(journalStorageKey(owner), async () => {
    const store = await read(owner);
    const next: Store = { notes: store.notes.filter(n => n.id !== id),
      pending: owner ? [...store.pending.filter(p => p.id !== id), { id, op: "delete" }] : [] };
    await write(owner, next);
    return finish(owner, next);
  });
}
export const readJournalDraft = (owner: JournalScope): Promise<JournalNote | null> => serial(journalDraftKey(owner), async () => {
  const raw = await AsyncStorage.getItem(journalDraftKey(owner));
  return raw ? JSON.parse(raw) : null;
});
export function writeJournalDraft(owner: JournalScope, note: JournalNote | null): Promise<void> {
  return serial(journalDraftKey(owner), () => note
    ? AsyncStorage.setItem(journalDraftKey(owner), JSON.stringify(note))
    : AsyncStorage.removeItem(journalDraftKey(owner)));
}

export async function clearJournalOwner(owner: string): Promise<void> {
  await Promise.all([
    serial(journalStorageKey(owner), () => AsyncStorage.removeItem(journalStorageKey(owner))),
    writeJournalDraft(owner, null),
  ]);
}
