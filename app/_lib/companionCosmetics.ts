export type CompanionCosmetic = {
  id: "cosmetic:aurora-burst" | "cosmetic:night-keepsake" | "cosmetic:satellite-banner";
  title: string;
  detail: string;
  coinPrice: number;
};

/** Prices are display copies of the server catalog. The server charges its own price. */
export const COMPANION_COSMETICS: CompanionCosmetic[] = [
  {
    id: "cosmetic:aurora-burst",
    title: "Aurora burst",
    detail: "Taps spark with aurora marks. The companion and its perks stay the same.",
    coinPrice: 250,
  },
  {
    id: "cosmetic:night-keepsake",
    title: "Night keepsake tint",
    detail: "Keepsakes on the island use a night tint. Nothing about rewards changes.",
    coinPrice: 250,
  },
  {
    id: "cosmetic:satellite-banner",
    title: "Satellite banner",
    detail: "A banner on a legendary satellite. The perk stays exactly the same.",
    coinPrice: 400,
  },
];

export function cosmeticById(id: string | null | undefined): CompanionCosmetic | null {
  return COMPANION_COSMETICS.find((item) => item.id === id) ?? null;
}
