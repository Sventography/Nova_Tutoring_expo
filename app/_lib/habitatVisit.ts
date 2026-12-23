export type HabitatWalk = {
  id: "library" | "observatory" | "pavilion";
  label: string;
  href: string;
};

export const HABITAT_LEVEL = 10;
export const LEGENDARY_VISITS: Record<string, { label: string; href: string }> = {
  mechaOwl: { label: "Review achievements", href: "/(tabs)/achievements" },
  chronoFox: { label: "Open a quiz", href: "/(tabs)/quiz" },
  axolotlOracle: { label: "See the streak shield", href: "/(tabs)/island" },
  astralNova: { label: "Open today's riddles", href: "/(tabs)/brainteasers" },
  celestra: { label: "See the streak", href: "/(tabs)/island" },
  aetherwyrm: { label: "Open the shop", href: "/(tabs)/shop" },
};

export const HABITAT_WALKS: HabitatWalk[] = [
  { id: "library", label: "Walk to the library", href: "/(tabs)/flashcards" },
  { id: "observatory", label: "Walk to the observatory", href: "/expeditions" },
  { id: "pavilion", label: "Walk to the pavilion", href: "/daily-quests" },
];

export function habitatComment(input: {
  islandLevel: number;
  milestoneTitle?: string | null;
  districtName?: string | null;
  residentTitle?: string | null;
}): string | null {
  if (input.islandLevel < HABITAT_LEVEL) return null;
  const who = input.residentTitle || "Your companion";
  const place = input.milestoneTitle ? `${who} notices ${input.milestoneTitle}.` : `${who} is home in the habitat.`;
  const district = input.districtName ? ` The ${input.districtName} district is part of this island.` : "";
  return `${place}${district} Tap a walk when you want to study from here.`;
}
