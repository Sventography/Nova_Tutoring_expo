/** The presentation catalog has one product card per family. Only an exact
 * fulfillment SKU (plus the existing size, where applicable) leaves the app. */
export type MerchVariant = Readonly<{ sku: string; label: string; hex?: string }>;

function apparel(base: string, grey = false): readonly MerchVariant[] {
  return [
    { sku: base, label: "Black", hex: "#181C24" },
    { sku: base + "_navy", label: "Navy", hex: "#213865" },
    { sku: base + "_maroon", label: "Maroon", hex: "#85283E" },
    ...(grey ? [{ sku: base + "_sport_grey", label: "Sport Grey", hex: "#B9BEC5" }] : []),
  ];
}

const families: readonly (readonly MerchVariant[])[] = [
  apparel("hoodie_nova", true),
  apparel("tee_nova_glow", true),
  apparel("hat"),
  apparel("beanie_nova"),
  apparel("sweat_bottoms"),
  [
    { sku: "keychain_nova", label: "Original" },
    { sku: "keychain_logo", label: "Logo" },
    { sku: "keychain_lunis", label: "Lunis" },
    { sku: "keychain_nova_charm", label: "Nova" },
  ],
];

const bySku = new Map<string, readonly MerchVariant[]>();
for (const options of families) {
  for (const option of options) bySku.set(option.sku, options);
}

export function variantsFor(sku: string): readonly MerchVariant[] {
  return bySku.get(sku) ?? [];
}

export function isNewMerchVariant(sku: string): boolean {
  const options = bySku.get(sku);
  return !!options && options[0].sku !== sku;
}

const singleSpins = new Set([
  "pajamas", "pajama_bottoms", "lantern_keychain", "phone_case", "stationery_set",
  "pillow_nova", "pillow_lunis",
  "plushie_nova_pajamas", "plushie_bunny_classic", "plushie_bunny_white", "plushie_star",
  "plushie_bunny_book", "plushie_devil", "plushie_purple",
]);

export const hasMerchSpin = (sku: string) => bySku.has(sku) || singleSpins.has(sku);
