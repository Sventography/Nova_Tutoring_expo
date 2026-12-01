// The lantern mixes light, not paint. Each pair is order-independent.
export const LIGHTS = {
  red: "#fb7185",
  green: "#4ade80",
  blue: "#60a5fa",
} as const;

export type Light = keyof typeof LIGHTS;

export function mixLanternLight(first: Light, second: Light) {
  if (first === second) return { name: first, color: LIGHTS[first], opensTrail: false };
  const colors = [first, second].sort().join("+");
  if (colors === "blue+green") return { name: "cyan", color: "#67e8f9", opensTrail: true };
  if (colors === "blue+red") return { name: "magenta", color: "#f0abfc", opensTrail: false };
  return { name: "yellow", color: "#fde047", opensTrail: false };
}

export function lanternProgressKey(owner: string | null) {
  return `nova.island.lunis-lantern.v1:${owner ? `account:${owner}` : "guest"}`;
}
