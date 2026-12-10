// Plushies stay visible in the Shop and are not for sale yet.
// One helper so the list, the cards, and the redemption handlers agree.

export const COMING_SOON_PLUSHIE_LABEL = "Coming Soon!!";

export function isComingLaterPlushie(
  it: { category?: string | null; id?: string | null } | null | undefined
): boolean {
  if (!it || typeof it !== "object") return false;
  if (it.category === "plushies") return true;
  const id = typeof it.id === "string" ? it.id : "";
  return id.startsWith("plushie_") || id.includes("_plushie");
}

/** Stable partition: everything else keeps its order, then plushies in their order. */
export function sortShopItemsPlushiesLast<T>(items: readonly T[]): T[] {
  const rest: T[] = [];
  const plushies: T[] = [];
  for (const item of items) {
    if (isComingLaterPlushie(item as { category?: string | null; id?: string | null })) {
      plushies.push(item);
    } else {
      rest.push(item);
    }
  }
  return rest.concat(plushies);
}
