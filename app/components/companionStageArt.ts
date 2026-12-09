import type { ImageSourcePropType } from "react-native";

/**
 * Stage art is the existing companion illustration, prepared so the floating
 * companion can show the whole character. Cutouts have a flat backdrop
 * removed. Scenes keep the painted background and sit in a portrait card
 * instead of a circle. Perk, price, and ownership data are untouched.
 */
export type StageKind = "cutout" | "scene";

export type StageArt = {
  source: ImageSourcePropType;
  aspect: number;
  kind: StageKind;
};

const ART: Record<string, StageArt> = {
  mechaowl: {
    source: require("../assets/companions/stage/mecha_owl.png"),
    aspect: 1.0691,
    kind: "cutout",
  },
  chronofox: {
    source: require("../assets/companions/stage/chrono_fox.png"),
    aspect: 1.002,
    kind: "cutout",
  },
  celestra: {
    source: require("../assets/companions/stage/celestra.png"),
    aspect: 1.0753,
    kind: "cutout",
  },
  axolotloracle: {
    source: require("../assets/companions/stage/axolotl_oracle.png"),
    aspect: 1.1308,
    kind: "cutout",
  },
  astralnova: {
    source: require("../assets/companions/stage/astral_nova.png"),
    aspect: 0.9091,
    kind: "cutout",
  },
  aetherwyrm: {
    source: require("../assets/companions/stage/aetherwyrm.png"),
    aspect: 0.6676,
    kind: "cutout",
  },
  novabunnycoin: {
    source: require("../assets/companions/stage/nova_bunny_coin.png"),
    aspect: 0.7625,
    kind: "cutout",
  },
  novabunny: {
    source: require("../assets/companions/stage/nova_bunny_coin.png"),
    aspect: 0.7625,
    kind: "cutout",
  },
  balloons: {
    source: require("../assets/companions/stage/balloons.png"),
    aspect: 0.6662,
    kind: "scene",
  },
  hearts: {
    source: require("../assets/companions/stage/hearts.png"),
    aspect: 0.6662,
    kind: "scene",
  },
  sleepymoon: {
    source: require("../assets/companions/stage/sleepy_moon.png"),
    aspect: 0.7681,
    kind: "cutout",
  },
  starblow: {
    source: require("../assets/companions/stage/star_blow.png"),
    aspect: 0.6947,
    kind: "cutout",
  },
  starexplode: {
    source: require("../assets/companions/stage/star_explode.png"),
    aspect: 0.6662,
    kind: "scene",
  },
  starthrow: {
    source: require("../assets/companions/stage/star_throw.png"),
    aspect: 0.7544,
    kind: "cutout",
  },
  party3d2: {
    source: require("../assets/companions/stage/3d_party2.png"),
    aspect: 1,
    kind: "scene",
  },
  party3d: {
    source: require("../assets/companions/stage/3d_party.png"),
    aspect: 1,
    kind: "scene",
  },
  party2: {
    source: require("../assets/companions/stage/3d_party2.png"),
    aspect: 1,
    kind: "scene",
  },
  party: {
    source: require("../assets/companions/stage/3d_party.png"),
    aspect: 1,
    kind: "scene",
  },
  coins: {
    source: require("../assets/companions/stage/coins.png"),
    aspect: 1,
    kind: "scene",
  },
  study2: {
    source: require("../assets/companions/stage/study_2.png"),
    aspect: 0.7339,
    kind: "cutout",
  },
  study: {
    source: require("../assets/companions/stage/study.png"),
    aspect: 0.7607,
    kind: "cutout",
  },
  read: {
    source: require("../assets/companions/stage/read.png"),
    aspect: 0.8351,
    kind: "cutout",
  },
};

const MATCH_ORDER = [
  "mechaowl",
  "chronofox",
  "celestra",
  "axolotloracle",
  "astralnova",
  "aetherwyrm",
  "novabunnycoin",
  "novabunny",
  "sleepymoon",
  "starblow",
  "starexplode",
  "starthrow",
  "balloons",
  "hearts",
  "party3d2",
  "party3d",
  "party2",
  "party",
  "coins",
  "study2",
  "study",
  "read",
] as const;

function token(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function stageArtForCompanion(
  id: string | null | undefined
): StageArt | null {
  const text = token(id);
  if (!text) return null;
  const key = MATCH_ORDER.find((name) => text.includes(name));
  return key ? ART[key] : null;
}

const FRAME = {
  legendary: { width: 176, height: 198 },
  common: { width: 142, height: 170 },
};

export function stageFrameFor(
  id: string | null | undefined,
  legendary: boolean
): { width: number; height: number } {
  const art = stageArtForCompanion(id);
  const max = legendary ? FRAME.legendary : FRAME.common;
  const aspect = art?.aspect ?? 1;
  let width = max.width;
  let height = width / aspect;
  if (height > max.height) {
    height = max.height;
    width = height * aspect;
  }
  return {
    width: Math.round(width),
    height: Math.round(height),
  };
}

export type PresenceMotion = "idle" | "hop" | "delight" | "lean" | "settle";

const DELIGHT = new Set([
  "balloon_spin",
  "party_spin",
  "streamer_spin",
  "coin_flip",
  "heart_twirl",
  "light_show",
  "victory_dance",
  "party_shimmy",
  "neon_dance",
  "star_burst",
  "coin_rain",
  "shake",
  "compress",
  "star_puff",
]);

const HOP = new Set([
  "happy_bounce",
  "big_hop",
  "double_hop",
  "float_up",
  "coin_toss",
  "balloon_sway",
  "star_arc",
  "star_toss",
  "target_toss",
  "heart_trail",
  "star_gust",
]);

const LEAN = new Set([
  "ear_wiggle",
  "page_turn",
  "paw_wave",
  "book_nod",
  "sleepy_tilt",
]);

const SETTLE = new Set([
  "gentle_bob",
  "heart_pulse",
  "star_breath",
  "yawn",
  "curl_up",
  "reading_pose",
]);

/** Maps an existing animation name onto a small, non-spinning reaction. */
export function presenceMotionFor(animation: string): PresenceMotion {
  if (DELIGHT.has(animation)) return "delight";
  if (HOP.has(animation)) return "hop";
  if (LEAN.has(animation)) return "lean";
  if (SETTLE.has(animation)) return "settle";
  return "hop";
}

export type LegendaryVisual = {
  accent: string;
  accentSoft: string;
  secondary: string;
};

/** Colors only. Ability text and coin rates stay with the companion record. */
export function legendaryVisualForId(
  id: string | null | undefined
): LegendaryVisual | null {
  const text = token(id);
  if (!text) return null;
  if (text.includes("mechaowl")) {
    return {
      accent: "#67E8F9",
      accentSoft: "rgba(34,211,238,0.30)",
      secondary: "#FDE047",
    };
  }
  if (text.includes("chronofox")) {
    return {
      accent: "#F59E0B",
      accentSoft: "rgba(245,158,11,0.30)",
      secondary: "#FDE68A",
    };
  }
  if (text.includes("celestra")) {
    return {
      accent: "#7DD3FC",
      accentSoft: "rgba(56,189,248,0.28)",
      secondary: "#C4B5FD",
    };
  }
  if (text.includes("axolotl")) {
    return {
      accent: "#60A5FA",
      accentSoft: "rgba(96,165,250,0.30)",
      secondary: "#F0ABFC",
    };
  }
  if (text.includes("astralnova") || text.includes("astral")) {
    return {
      accent: "#E879F9",
      accentSoft: "rgba(232,121,249,0.28)",
      secondary: "#FDE047",
    };
  }
  if (text.includes("aetherwyrm") || text.includes("wyrm")) {
    return {
      accent: "#A78BFA",
      accentSoft: "rgba(139,92,246,0.32)",
      secondary: "#22D3EE",
    };
  }
  return null;
}
