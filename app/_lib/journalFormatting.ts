export type JournalBlockKind = "paragraph" | "heading" | "check" | "bullet";
export type JournalBlock = { line: number; end: number; kind: JournalBlockKind; text: string; checked: boolean };

const linesOf = (body: string) => body.split(/\r\n|\r|\n/);
const markers = { heading: "## ", check: "☐ ", bullet: "• " } as const;

export function journalBlocks(body: string): JournalBlock[] {
  const blocks: JournalBlock[] = [];
  linesOf(body).forEach((raw, line) => {
    const mark = raw.match(/^(##|☐|☑|•)(?:[ \t]|$)/);
    const previous = blocks[blocks.length - 1];
    if (!mark && previous?.kind === "paragraph") {
      previous.text += "\n" + raw;
      previous.end = line;
    } else {
      blocks.push({ line, end: line, kind: !mark ? "paragraph" : mark[1] === "##" ? "heading" :
        mark[1] === "•" ? "bullet" : "check", text: mark ? raw.slice(mark[0].length) : raw, checked: mark?.[1] === "☑" });
    }
  });
  return blocks;
}

export function editJournalBlock(body: string, block: JournalBlock, value: string): string {
  const lines = linesOf(body);
  const start = block.kind === "paragraph" ? 0 : 2 + Number(block.kind === "heading");
  const capacity = 60000 - (body.length - lines.slice(block.line, block.end + 1).join("\n").length) - start;
  const text = (block.kind === "paragraph" ? value : value.replace(/[\r\n]+/g, " ")).slice(0, Math.max(capacity, 0));
  const prefix = block.kind === "paragraph" ? "" : block.kind === "check" && block.checked ? "☑ " : markers[block.kind];
  lines.splice(block.line, block.end - block.line + 1, prefix + text);
  return lines.join("\n");
}

export function editCurrentJournalBlock(body: string, rendered: JournalBlock, value: string): string {
  const current = journalBlocks(body).find(block => block.line === rendered.line);
  if (!current || current.kind !== rendered.kind) return body;
  return editJournalBlock(body, current, value);
}

export function appendJournalBlock(body: string, kind: JournalBlockKind) {
  if (kind === "paragraph") {
    const last = journalBlocks(body).at(-1);
    if (last?.kind === "paragraph") return { body, line: last.line };
  }
  const next = (body ? body + "\n" : "") + (kind === "paragraph" ? "" : markers[kind]);
  return next.length <= 60000 ? { body: next, line: body ? linesOf(body).length : 0 } : null;
}

export function toggleJournalCheck(body: string, line: number): string {
  if (!Number.isSafeInteger(line) || line < 0) return body;
  let offset = 0;
  const breaks = /\r\n|\r|\n/g;
  for (let index = 0; index < line; index++) {
    if (!breaks.exec(body)) return body;
    offset = breaks.lastIndex;
  }
  const marker = body[offset];
  const next = body[offset + 1];
  if ((marker !== "☐" && marker !== "☑") ||
      (next !== undefined && !/[ \t\r\n]/.test(next))) return body;
  return body.slice(0, offset) + (marker === "☑" ? "☐" : "☑") + body.slice(offset + 1);
}

export function journalHasText(body: string): boolean {
  return journalBlocks(body).some(block => Boolean(block.text.trim()));
}
