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

export function appendJournalBlock(body: string, kind: JournalBlockKind) {
  if (kind === "paragraph") {
    const last = journalBlocks(body).at(-1);
    if (last?.kind === "paragraph") return { body, line: last.line };
  }
  const next = (body ? body + "\n" : "") + (kind === "paragraph" ? "" : markers[kind]);
  return next.length <= 60000 ? { body: next, line: body ? linesOf(body).length : 0 } : null;
}

export function toggleJournalCheck(body: string, line: number): string {
  const lines = linesOf(body);
  const raw = lines[line];
  if (!raw || !/^[☐☑](?:[ \t]|$)/.test(raw)) return body;
  lines[line] = (raw[0] === "☑" ? "☐" : "☑") + raw.slice(1);
  return lines.join("\n");
}

export function journalHasText(body: string): boolean {
  return journalBlocks(body).some(block => Boolean(block.text.trim()));
}
