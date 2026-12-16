import type { ArchiveFlags, ArgDiscoveryState } from "../utils/argState";
import { foundPages } from "./hiddenArchive";
import { PAGES, type PageId, type Hand } from "./archiveArtifacts";
import { journalBlocks } from "./journalFormatting";

export type JournalNote = {
  id: string; title: string; subject: string; body: string; pinned: boolean;
  createdAt: string; updatedAt: string;
};
export type RecoveredNote = { id: PageId; title: string; body: string; author: Hand };
export type JournalScope = string | null;
export const journalStorageKey = (owner: JournalScope) =>
  "@nova/journal/v1/" + (owner ? "user/" + encodeURIComponent(owner) : "guest");
export const journalDraftKey = (owner: JournalScope) => journalStorageKey(owner) + "/draft";

export function recoveredNotes(state: ArgDiscoveryState, flags: ArchiveFlags): RecoveredNote[] {
  return [...foundPages(state, flags)].map(id => ({ id, ...PAGES[id] }));
}
export function matchingNotes(notes: JournalNote[], query: string): JournalNote[] {
  const q = query.trim().toLocaleLowerCase();
  return notes.filter(n => !q || [n.title,n.subject,n.body].some(s => s.toLocaleLowerCase().includes(q)))
    .sort((a,b) => Number(b.pinned)-Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
}
export function noteText(note: Pick<JournalNote, "title" | "body">): string {
  return note.title + "\n\n" + note.body;
}
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] || ch));
}
export function noteHtml(note: Pick<JournalNote, "title" | "body">): string {
  const body = journalBlocks(note.body).map(block => {
    const text = escapeHtml(block.text);
    return block.kind === "heading" ? '<h2>' + text + '</h2>' : '<div>' +
      (block.kind === "check" ? (block.checked ? "☑ " : "☐ ") : block.kind === "bullet" ? "• " : "") +
      (text ? (block.kind === "check" && block.checked ? '<s>' + text + '</s>' : text) : '<br>') + '</div>';
  }).join("");
  return '<!doctype html><html><head><meta charset="UTF-8"><style>body{font:16px system-ui,sans-serif;color:#222;margin:42px}h1{font-size:25px}h2{font-size:20px;margin:.4em 0}article{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}</style></head><body><h1>' +
    escapeHtml(note.title) + '</h1><article>' + body + '</article></body></html>';
}

export function makeJournalNote(title = "", body = "", subject = ""): JournalNote {
  const now = new Date().toISOString();
  return { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 13), title, body, subject, pinned: false, createdAt: now, updatedAt: now };
}

// Postgres char_length counts Unicode code points. JavaScript slice counts UTF-16 units.
export function clipJournalText(value: string, max: number): string {
  return Array.from(value).slice(0, max).join("");
}

export function buildJournalCopy(source: string, key: string, title: string, body: string, subject = ""): JournalNote {
  const note = makeJournalNote(
    clipJournalText(title.trim(), 160) || "Untitled note",
    clipJournalText(body, 60000),
    clipJournalText(subject, 80),
  );
  const id = clipJournalText(`${source}-${key}`.replace(/[^a-zA-Z0-9_-]/g, ""), 100);
  if (id.length < 3) throw new Error("Journal copy needs a source.");
  return { ...note, id };
}
