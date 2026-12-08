import "react-native-get-random-values";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { noteTransportFailure, noteTransportSuccess } from "./connectivity";
import { clipJournalText, journalStorageKey, journalDraftKey, type JournalScope, type JournalNote } from "./journalModel";

// Older v1 queues have no awaitingRead flag and still need to be sent.
export type JournalDraft = JournalNote & { expected?: JournalNote | null };
type Attempt = { client: string; sequence: number; mutation: string; note: JournalNote | null };
type Expected = { base: JournalNote | null; attempts?: Attempt[] };
type Pending = { id: string; expected?: Expected; client?: string; sequence?: number; mutation?: string; awaitingRead?: true } & (
  | { op: "save"; note: JournalNote }
  | { op: "delete" }
);
export type JournalReview = { key: string; id: string } & (
  | { op: "save"; note: JournalNote }
  | { op: "delete" }
);
type Store = { notes: JournalNote[]; pending: Pending[]; reviews?: JournalReview[]; cursor?: { client: string; sequence: number } };
export type JournalResult = { notes: JournalNote[]; reviews: JournalReview[]; pending: number; syncFailed: boolean; revision: number };
const queues = new Map<string, Promise<unknown>>();
const failedOwners = new Set<string>();
let revision = 0;
const listeners = new Set<(owner: JournalScope, result: JournalResult) => void>();
function serial<T>(key: string, task: () => Promise<T>): Promise<T> {
  // Tabs sharing one storage key must allocate and send the cursor in the same order.
  const locks = (globalThis.navigator as {
    locks?: { request<R>(key: string, action: () => Promise<R>): Promise<R> };
  } | undefined)?.locks;
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined)
    .then(() => locks ? locks.request(key, task) : task());
  queues.set(key, next);
  void next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => undefined);
  return next;
}
async function read(owner: JournalScope): Promise<Store> {
  const raw = await AsyncStorage.getItem(journalStorageKey(owner));
  if (!raw) return { notes: [], pending: [] };
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed.notes) || !Array.isArray(parsed.pending)) throw Error("Journal data is invalid.");
  // Earlier candidate queues referenced their client through the store cursor.
  // Bind it before recovery may rotate that cursor for this restored copy.
  for (const p of parsed.pending) {
    if (p.sequence && !p.client && parsed.cursor) p.client = parsed.cursor.client;
  }
  return parsed;
}
async function write(owner: JournalScope, store: Store) {
  await AsyncStorage.setItem(journalStorageKey(owner), JSON.stringify(store));
  revision += 1;
}
function result(store: Store, syncFailed = false): JournalResult {
  return { notes: store.notes, reviews: store.reviews ?? [], pending: store.pending.length, syncFailed, revision };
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
function notePayload(note: JournalNote) {
  return { title: note.title, subject: note.subject, body: note.body,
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
function newClientId() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
async function journalRpc(owner: string, change: Pending, op: "save" | "delete" | "confirm") {
  if (!change.client || !change.sequence || !change.mutation) throw Error("Missing durable Journal mutation identity.");
  const { data, error } = await supabase.rpc("nova_apply_journal_mutation", {
    ...(op !== "confirm" && change.expected ? { p_expected: {
      base: change.expected.base ? notePayload(change.expected.base) : null,
      attempts: change.expected.attempts?.map(attempt => ({
        ...attempt, note: attempt.note ? notePayload(attempt.note) : null,
      })) ?? [],
    } } : {}),
    p_owner: owner, p_client: change.client, p_sequence: change.sequence, p_mutation: change.mutation, p_op: op,
    p_id: change.id, p_note: op === "save" && change.op === "save" ? notePayload(change.note) : null,
  });
  if (error) throw error;
  if (!data || !["applied", "replayed", "conflict", "changed"].includes(data.status) || typeof data.present !== "boolean") {
    throw Error("Invalid Journal mutation receipt.");
  }
  return data as { status: "applied" | "replayed" | "conflict" | "changed"; present: boolean };
}
async function readRemoteNote(owner: string, id: string): Promise<JournalNote | null> {
  const { data, error } = await supabase.from("journal_notes").select(noteColumns)
    .eq("user_id", owner).eq("id", id).maybeSingle();
  if (error) throw error;
  if (data === null) return null;
  if (data?.id !== id) throw Error("Journal read returned an unexpected row.");
  return fromRow(data);
}
async function readConfirms(owner: string, change: Pending, listed: JournalNote | undefined) {
  if (!listed) {
    if (change.op === "delete") return true;
    // A filtered list and a real deletion both omit the row. Only the owner's
    // authoritative, already-applied cursor can corroborate the latter.
    if (!change.mutation) return false;
    const receipt = await journalRpc(owner, change, "confirm");
    return receipt.status === "replayed" && !receipt.present;
  }
  if (change.op === "save" && sameNote(change.note, listed)) return true;

  // A conflicting list entry may be stale or may be another device's later write.
  // Verify that row independently. Device edit timestamps cannot order server writes.
  const current = await readRemoteNote(owner, change.id);
  return current !== null && sameNote(current, listed);
}
function keepForReview(store: Store, change: Pending, rotate = true): Store {
  const key = change.mutation ?? newClientId();
  const review: JournalReview = change.op === "save"
    ? { key, id: change.id, op: "save", note: change.note }
    : { key, id: change.id, op: "delete" };
  return {
    ...store,
    cursor: rotate && store.cursor?.client === change.client ? undefined : store.cursor,
    pending: store.pending.filter(p => p.id !== change.id),
    notes: store.notes.filter(note => note.id !== change.id),
    reviews: [...(store.reviews ?? []), review],
  };
}
async function reconcile(owner: string, store: Store, remote: Map<string, JournalNote>): Promise<Store> {
  const pending: Pending[] = [];
  for (const change of store.pending) {
    const listed = remote.get(change.id);
    if (change.sequence && !change.mutation && change.awaitingRead) {
      // An older checkpoint did not establish which intent won a restored-client collision.
      // Matching content (or a completed deletion) satisfies the intent without any write.
      if (change.op === "save" ? !listed || !sameNote(change.note, listed) : !!listed) {
        store = keepForReview(store, change);
      }
    } else if (!(await readConfirms(owner, change, listed))) {
      pending.push(change);
    }
  }
  if (!pending.length) return { ...store, notes: [...remote.values()], pending };

  // Absence on a suspect list cannot retire a pending delete.
  pending.push(...store.pending.filter(change => change.op === "delete" && !remote.has(change.id)));
  const notes = new Map(remote);
  const changedIds = new Set(store.pending.map(change => change.id));
  // A never-observed upload can remain pending indefinitely. Recheck other cached
  // notes omitted by this list so a deletion on another device can still take effect.
  for (const { id } of store.notes) {
    if (notes.has(id) || changedIds.has(id)) continue;
    const current = await readRemoteNote(owner, id);
    if (current) notes.set(id, current);
  }
  for (const change of pending) {
    if (change.op === "save") notes.set(change.id, change.note);
    else notes.delete(change.id);
  }
  return { ...store, notes: [...notes.values()], pending };
}
async function sync(owner: JournalScope, store: Store): Promise<JournalResult> {
  if (!owner) return result(store);
  try {
    await requireJournalOwner(owner);
    for (let change of store.pending) {
      if (change.awaitingRead) continue;
      if (change.sequence && !change.mutation) {
        const next = keepForReview(store, change);
        await write(owner, next);
        store = next;
        continue;
      }
      if (!change.sequence) {
        const cursor = { client: store.cursor?.client ?? newClientId(), sequence: (store.cursor?.sequence ?? 0) + 1 };
        if (!Number.isSafeInteger(cursor.sequence)) throw Error("Journal cursor exhausted.");
        change = { ...change, client: cursor.client, sequence: cursor.sequence, mutation: newClientId() };
        const next = { ...store, cursor, pending: store.pending.map(p => p.id === change.id ? change : p) };
        // Persist the identity even for v1 queues before the server can see a write.
        await write(owner, next);
        store = next;
      }
      const receipt = await journalRpc(owner, change, change.op);
      const delivered: Pending = { ...change, awaitingRead: true };
      const next = receipt.status === "conflict" || receipt.status === "changed" ? keepForReview(store, change, receipt.status === "conflict") :
        { ...store, pending: store.pending.map(p => p.id === change.id ? delivered : p) };
      await write(owner, next);
      store = next;
    }
    const remote = new Map<string, JournalNote>();
    const pageSize = 200;
    let afterId: string | null = null;
    for (;;) {
      let query = supabase.from("journal_notes").select(noteColumns).eq("user_id", owner);
      // Earlier rows can disappear on another device while the next page is in flight.
      if (afterId !== null) query = query.gt("id", afterId);
      const { data: rows, error: fetchError } = await query.order("id").limit(pageSize);
      if (fetchError) throw fetchError;
      if (!Array.isArray(rows)) throw Error("Journal read returned no page.");
      for (const row of rows) remote.set(row.id, fromRow(row));
      if (rows.length < pageSize) break;
      afterId = rows[rows.length - 1].id;
    }
    const next = await reconcile(owner, store, remote);
    await requireJournalOwner(owner);
    await write(owner, next);
    failedOwners.delete(owner);
    noteTransportSuccess();
    return finish(owner, next, next.pending.length > 0);
  } catch {
    // Local edits remain durable; never replace them with an empty list on a network error.
    if (owner) failedOwners.add(owner);
    noteTransportFailure();
    return finish(owner, store, true);
  }
}
export function loadJournalLocal(owner: JournalScope): Promise<JournalResult> {
  return serial(journalStorageKey(owner), async () => result(await read(owner)));
}
export function syncJournal(owner: JournalScope): Promise<JournalResult> {
  return serial(journalStorageKey(owner), async () => sync(owner, await read(owner)));
}
export function journalHasPending(owner: JournalScope): Promise<boolean> {
  if (!owner) return Promise.resolve(false);
  return serial(journalStorageKey(owner), async () => (await read(owner)).pending.length > 0);
}
export function journalSyncFailed(owner: string): boolean {
  return failedOwners.has(owner);
}
function mutationBase(store: Store, id: string) {
  const pending = store.pending.find(change => change.id === id);
  const note = store.notes.find(item => item.id === id) ?? null;
  if (!pending || pending.awaitingRead) return { base: note };
  if (!pending.sequence) return pending.expected;
  if (!pending.client || !pending.mutation || !pending.expected) return undefined;
  // If a previous send lost its response, only its durable server receipt
  // authorizes replacing that optimistic version instead of the original base.
  const attempt = { client: pending.client, sequence: pending.sequence, mutation: pending.mutation, note };
  return { ...pending.expected, attempts: [...(pending.expected.attempts ?? []), attempt] };
}
async function reviewStaleEdit(owner: JournalScope, store: Store, change: JournalReview) {
  const next = { ...store, reviews: [...(store.reviews ?? []), change] };
  await write(owner, next);
  return finish(owner, next);
}
function matchesCached(store: Store, id: string, expected: JournalNote | null) {
  const cached = store.notes.find(n => n.id === id);
  return cached && expected ? sameNote(cached, expected) : !cached && !expected;
}
export function saveJournalNote(owner: JournalScope, note: JournalNote, options?: { ifAbsent?: boolean; expected?: JournalNote | null }): Promise<JournalResult & { duplicate: boolean }> {
  return serial(journalStorageKey(owner), async () => {
    const stored = durableNote(note);
    const store = await read(owner);
    if (options?.ifAbsent && (store.notes.some(n => n.id === stored.id) ||
        store.reviews?.some(r => r.op === "save" && r.id === stored.id))) {
      return { ...result(store), duplicate: true };
    }
    if (options?.expected !== undefined && !matchesCached(store, stored.id, options.expected)) {
      const reviewed = await reviewStaleEdit(owner, store, { key: newClientId(), id: stored.id, op: "save", note: stored });
      return { ...reviewed, duplicate: false };
    }
    const expected = mutationBase(store, stored.id);
    const next: Store = { ...store, notes: [stored, ...store.notes.filter(n => n.id !== stored.id)],
      pending: owner ? [...store.pending.filter(p => p.id !== stored.id), { id: stored.id, op: "save", note: stored, expected }] : [] };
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
export function deleteJournalNote(owner: JournalScope, id: string, seen?: JournalNote): Promise<JournalResult> {
  return serial(journalStorageKey(owner), async () => {
    const store = await read(owner);
    if (seen && !matchesCached(store, id, seen)) {
      return reviewStaleEdit(owner, store, { key: newClientId(), id, op: "delete" });
    }
    const expected = mutationBase(store, id);
    const next: Store = { ...store, notes: store.notes.filter(n => n.id !== id),
      pending: owner ? [...store.pending.filter(p => p.id !== id), { id, op: "delete", expected }] : [] };
    await write(owner, next);
    return finish(owner, next);
  });
}
export async function resolveJournalReview(owner: JournalScope, key: string, action: "copy" | "delete" | "dismiss") {
  return serial(journalStorageKey(owner), async () => {
    const store = await read(owner);
    const review = store.reviews?.find(item => item.key === key);
    if (!review) return result(store);
    const next: Store = { ...store, reviews: store.reviews!.filter(item => item.key !== key) };
    if (action === "copy" && review.op === "save") {
      const now = new Date().toISOString();
      const note = { ...review.note, id: newClientId(), createdAt: now, updatedAt: now };
      next.notes = [note, ...next.notes];
      if (owner) next.pending = [...next.pending, { id: note.id, op: "save", note, expected: { base: null } }];
    } else if (action === "delete" && review.op === "delete") {
      const expected = mutationBase(store, review.id);
      next.notes = next.notes.filter(note => note.id !== review.id);
      if (owner) next.pending = [...next.pending.filter(p => p.id !== review.id), { id: review.id, op: "delete", expected }];
    } else if (action !== "dismiss") {
      throw Error("Invalid Journal review decision.");
    }
    await write(owner, next);
    return finish(owner, next);
  });
}

export const readJournalDraft = (owner: JournalScope): Promise<JournalDraft | null> => serial(journalDraftKey(owner), async () => {
  const raw = await AsyncStorage.getItem(journalDraftKey(owner));
  return raw ? JSON.parse(raw) : null;
});
export function writeJournalDraft(owner: JournalScope, note: JournalDraft | null): Promise<void> {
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
