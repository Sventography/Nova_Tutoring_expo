// A gallery attaches to the selected merchandise SKU, never the parent card.
// Missing variants must not inherit Black or an older logo from the catalog.
const catalogImages = new Map<string, { key: string; label: string }>([
  ["hat", { key: "hat", label: "Black Nova cap" }],
  ["beanie_nova", { key: "beanie", label: "Black Nova beanie" }],
  ["keychain_nova", { key: "keychain", label: "Original Nova keychain" }],
  ["lantern_keychain", { key: "lantern_keychain", label: "Glowing Nova lantern keychain" }],
  ["pajamas", { key: "pajamas", label: "Nova pajama set" }],
  ["pajama_bottoms", { key: "pajama_bottoms", label: "Nova pajama bottoms" }],
  ["stationery_set", { key: "stationery", label: "Nova stationery set" }],
]);

// These catalog designs are illustrations. They keep the character picker,
// both pillow scenes and the original front/back plushie artwork.
const illustrated = new Set([
  "pillow_nova", "pillow_lunis",
  "plushie_nova_pajamas", "plushie_bunny_classic", "plushie_bunny_white", "plushie_star",
  "plushie_bunny_book", "plushie_devil", "plushie_purple",
]);

export function catalogImage(sku: string) {
  return catalogImages.get(sku);
}

export function hasIllustratedGallery(sku: string) {
  return illustrated.has(sku);
}

// Let the full image determine its frame rather than forcing wide product
// groups or tall stationery layouts into a square crop. Fit tall shots within
// a single mobile screen while preserving the original aspect ratio.
export function photoHeight(width: number, ratio: number, compact: boolean, screenHeight: number) {
  const limit = Math.max(170, Math.min(compact ? 300 : 480, screenHeight * (compact ? 0.42 : 0.58)));
  const natural = width > 0 && ratio > 0 ? width / ratio : compact ? 226 : 300;
  return Math.round(Math.min(limit, Math.max(110, natural)));
}
