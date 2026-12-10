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
