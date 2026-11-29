import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { clipJournalText, journalStorageKey, journalDraftKey, type JournalScope, type JournalNote } from "./journalModel";

type Pending = { id: string; op: "save"; note: JournalNote } | { id: string; op: "delete" };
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
async function sync(owner: JournalScope, store: Store): Promise<JournalResult> {
  if (!owner) return result(store);
  const pushed: JournalNote[] = [];
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || data.session?.user.id !== owner) return finish(owner, store, true);
    // Each acknowledged operation is removed from durable storage before the next one.
    // Retrying after a connection failure is safe because ids are stable and deletes are idempotent.
    while (store.pending.length) {
      const change = store.pending[0];
      const response = change.op === "save"
        ? await supabase.from("journal_notes").upsert(toRow(owner, change.note), { onConflict: "user_id,id" })
        : await supabase.from("journal_notes").delete().eq("user_id", owner).eq("id", change.id);
      if (response.error) throw response.error;
      if (change.op === "save") pushed.push(change.note);
      const next = { ...store, pending: store.pending.slice(1) };
      await write(owner, next);
      store = next;
    }
    const remote: JournalNote[] = [];
    for (let start = 0; ; start += 200) {
      const { data: rows, error: fetchError } = await supabase.from("journal_notes")
        .select("id,title,subject,body,pinned,created_at,updated_at")
        .eq("user_id", owner).order("id").range(start, start + 199);
      if (fetchError) throw fetchError;
      remote.push(...(rows ?? []).map(fromRow));
      if (!rows || rows.length < 200) break;
    }
    const remoteIds = new Set(remote.map(note => note.id));
    // A save is only acknowledged once the follow-up read returns it. An empty or
    // filtered read must not erase the local copy or any notes already on the device.
    const missing = pushed.filter(note => !remoteIds.has(note.id));
    if (missing.length) {
      const localIds = new Set(store.notes.map(note => note.id));
      const next = {
        notes: [...store.notes, ...remote.filter(note => !localIds.has(note.id))],
        pending: missing.map(note => ({ id: note.id, op: "save" as const, note })),
      };
      await write(owner, next);
      return finish(owner, next, true);
    }
    const next = { notes: remote, pending: [] };
    await write(owner, next);
    return finish(owner, next);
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
