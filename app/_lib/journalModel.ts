import type { ArchiveFlags, ArgDiscoveryState } from "../utils/argState";
import { ARG_ACT1_FINALE_REPLY } from "../utils/argState";
import { GARDEN_NOTE, TELESCOPE, RABBIT_LABEL, FOCUS_MARGIN, NORA_NOTEBOOK, CONTACT_SHEET, RELAY_TRANSCRIPT, LANTERN_SOURCE, SESSION_REVEAL, PENCIL_TRACE, LANTERN_TRACE, CURSOR_CLUE_LINES } from "./archiveArtifacts";

import { journalBlocks } from "./journalFormatting";

export type JournalNote = {
  id: string; title: string; subject: string; body: string; pinned: boolean;
  createdAt: string; updatedAt: string;
};
export type RecoveredNote = { id: string; title: string; body: string };
export type JournalScope = string | null;
export const journalStorageKey = (owner: JournalScope) =>
  "@nova/journal/v1/" + (owner ? "user/" + encodeURIComponent(owner) : "guest");
export const journalDraftKey = (owner: JournalScope) => journalStorageKey(owner) + "/draft";

export function recoveredNotes(state: ArgDiscoveryState, flags: ArchiveFlags): RecoveredNote[] {
  const rows: RecoveredNote[] = [];
  const add = (id: string, title: string, body: string) => rows.push({ id, title, body });
  if (flags.glowDescriptionRead) add("glow-description", "Glow", CURSOR_CLUE_LINES.glow);
  if (flags.orbDescriptionRead) add("orb-description", "Orb Glow", CURSOR_CLUE_LINES.orb);
  if (flags.starDescriptionRead) add("star-description", "Star Trail", CURSOR_CLUE_LINES.star);
  if (flags.pencilTraceRead) add("pencil", "Pencil marks", PENCIL_TRACE);
  if (flags.lanternTraceRead) add("lantern-trace", "A light", LANTERN_TRACE);
  if (flags.introduced) add("opening", "Loose fragment", "She was here first.");
  if (!state.entryNoteDiscovered) return rows;
  add("garden", "Garden note", GARDEN_NOTE);
  if (!state.seventeenthStarDiscovered) return rows;
  add("chart", "Telescope observation", [TELESCOPE.count, TELESCOPE.chart, TELESCOPE.note].join("\n\n"));
  if (!state.nvDiscovered) return rows;
  add("signature", "The signature", "N.V. — written beneath the pencil mark.");
  if (!state.whiteRabbitDiscovered) return rows;
  add("rabbit", "Old inventory label", RABBIT_LABEL);
  if (!state.focusPracticeNoteDiscovered) return rows;
  add("margin", "Practice margin", FOCUS_MARGIN);
  if (!state.libraryNotebookDiscovered) return rows;
  add("notebook", "Notebook page", NORA_NOTEBOOK);
  if (!state.lanternFolderDiscovered || !flags.copyUnlocked) return rows;
  add("folder", "Copy reference", "Lantern — two scraps survived: a contact sheet and a relay transcript.");
  if (!flags.copyRead) return rows;
  add("contact", "Contact sheet", CONTACT_SHEET.map(row => [row.number, row.mark, row.lettering].join(" / ")).join("\n"));
  add("relay", "Relay transcript", RELAY_TRANSCRIPT.join("\n"));
  add("source", "Recovery order", LANTERN_SOURCE);
  if (!flags.draftRestored) return rows;
  add("draft", "Recovered page", ARG_ACT1_FINALE_REPLY);
  if (!flags.completed || !state.argAct1Complete) return rows;
  add("handwriting", "Unfiled note", "I don't remember writing this.\nBut I remember the handwriting.");
  add("session", "Session 017", SESSION_REVEAL);
  return rows;
}
export function recoveredHeading(notes: RecoveredNote[]): string {
  return notes.some(note => note.id === "session") ? "Nora’s Notes" : "Retained Notes";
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
