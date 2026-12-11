import { paintArtworkToSvg, type PaintArtwork } from "./paint";
import type { CreativeStory } from "./progress";

export type Creation = { kind: "painting"; value: PaintArtwork } | { kind: "writing"; value: CreativeStory };
export type ExportAction = "save" | "print" | "share";
export function escapeMarkup(value: string): string { return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!)); }
export function creationFilename(title: string): string { return title.normalize("NFKD").replace(/[^a-zA-Z0-9\- _]/g, "").trim().replace(/\s+/g, "-").slice(0, 64) || "Nova-creation"; }
export function storyPlainText(story: CreativeStory): string { return story.title + "\n\n" + story.body; }

/** Self-contained print document; user content is text, never executable markup. */
export function creationPrintDocument(creation: Creation): string {
  const title = escapeMarkup(creation.value.title);
  const painting = creation.kind === "painting";
  const body = painting ? `<figure>${paintArtworkToSvg(creation.value)}</figure>` : `<article class="${creation.value.presentation === "poem" ? "poem" : creation.value.presentation === "letter" ? "letter" : "prose"}">${escapeMarkup(creation.value.body)}</article>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:;"><title>${title}</title><style>@page{size:letter;margin:18mm}*{box-sizing:border-box}html{background:white;color:#19262e}body{font-family:Georgia,serif;margin:0 auto;padding:28px;max-width:850px}header{border-bottom:1px solid #d7d1c5;margin-bottom:24px;padding-bottom:16px}.brand{font:10px system-ui,sans-serif;letter-spacing:2px;color:#5d6e6c}h1{font-size:28px;line-height:1.25;overflow-wrap:anywhere;margin:8px 0 0}article{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12pt;line-height:1.7;orphans:3;widows:3}.poem{font-size:13pt;line-height:1.8}.letter{font-family:Georgia,serif}figure{margin:0;break-inside:avoid}figure svg{width:100%;height:auto;max-height:225mm;display:block}footer{margin-top:24px;color:#64706e;font:10px system-ui,sans-serif}@media print{body{padding:0;max-width:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}@media screen{body{box-shadow:0 0 0 1px #ddd;margin:24px auto}}</style></head><body><header><div class="brand">NOVA · CREATIVE ISLAND</div><h1>${title}</h1></header>${body}<footer>${painting ? "An original painting" : "An original piece of writing"} · Created in Nova</footer></body></html>`;
}
