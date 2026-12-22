/** Catalog and deep-link helpers for the nine Night Studio flagship studios. */

import { MUSIC_STUDIO_MODULES } from "./studios/music/registry";
import { VISUAL_ARTS_STUDIO_MODULES } from "./studios/visualArts/registry";
import { CODING_SCIENCE_STUDIO_MODULES } from "./studios/codingScience/registry";

export type FlagshipWaveId = "music" | "visualArts" | "codingScience";

export type FlagshipStudioId =
  | "learn-to-sing"
  | "guitar-ukulele"
  | "piano"
  | "painting"
  | "cinematography"
  | "screenwriting"
  | "coding-lab"
  | "astronomy"
  | "anatomy-biology";

export type FlagshipStudioCard = {
  id: FlagshipStudioId;
  wave: FlagshipWaveId;
  title: string;
  summary: string;
  kicker: string;
};

export type FlagshipWave = {
  id: FlagshipWaveId;
  title: string;
  studios: readonly FlagshipStudioCard[];
};

export const FLAGSHIP_WAVES: readonly FlagshipWave[] = [
  {
    id: "music",
    title: "Music & Performance",
    studios: MUSIC_STUDIO_MODULES.map((module) => ({
      id: module.id,
      wave: "music" as const,
      title: module.title,
      summary: module.summary,
      kicker: "MUSIC & PERFORMANCE",
    })),
  },
  {
    id: "visualArts",
    title: "Visual Arts, Film & Storytelling",
    studios: VISUAL_ARTS_STUDIO_MODULES.map((module) => ({
      id: module.id,
      wave: "visualArts" as const,
      title: module.title,
      summary: module.summary,
      kicker: "VISUAL ARTS, FILM & STORYTELLING",
    })),
  },
  {
    id: "codingScience",
    title: "Coding & Science",
    studios: CODING_SCIENCE_STUDIO_MODULES.map((module) => ({
      id: module.id,
      wave: "codingScience" as const,
      title: module.title,
      summary: module.summary,
      kicker: "CODING & SCIENCE",
    })),
  },
];

export const FLAGSHIP_STUDIOS: readonly FlagshipStudioCard[] = FLAGSHIP_WAVES.flatMap((wave) => wave.studios);

const STUDIO_ALIASES: Record<string, FlagshipStudioId> = {
  "learn-to-sing": "learn-to-sing",
  singing: "learn-to-sing",
  "learn-to-sing-studio": "learn-to-sing",
  "guitar-ukulele": "guitar-ukulele",
  guitar: "guitar-ukulele",
  ukulele: "guitar-ukulele",
  piano: "piano",
  painting: "painting",
  "painting-drawing": "painting",
  cinematography: "cinematography",
  photography: "cinematography",
  screenwriting: "screenwriting",
  writing: "screenwriting",
  "coding-lab": "coding-lab",
  coding: "coding-lab",
  "coding-basics": "coding-lab",
  codingbasics: "coding-lab",
  "multi-language-coding-lab": "coding-lab",
  astronomy: "astronomy",
  "anatomy-biology": "anatomy-biology",
  anatomy: "anatomy-biology",
  biology: "anatomy-biology",
};

function firstParam(value: unknown): string {
  if (Array.isArray(value)) return firstParam(value[0]);
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function nightStudioParamString(value: unknown): string {
  if (Array.isArray(value)) return nightStudioParamString(value[0]);
  return typeof value === "string" ? value.trim() : "";
}

export function nightStudioDeepLinkGuardKey(params: {
  topic?: unknown;
  studio?: unknown;
  module?: unknown;
  ts?: unknown;
}): string | null {
  const studio = resolveNightStudioDeepLink(params);
  if (!studio) return null;
  return [studio.id, nightStudioParamString(params.ts)].join(":");
}

export function nightStudioDeepLinkPending(
  deepLinkKey: string | null,
  handledDeepLinkKey: string | null,
): boolean {
  return Boolean(deepLinkKey) && handledDeepLinkKey !== deepLinkKey;
}

export type NightStudioSurface = "splash" | "hub" | "studio" | "lesson" | "pending";

/** Pick a visible Night Studio surface so a handled deep link can never leave a blank tab. */
export function nightStudioVisibleSurface(input: {
  entered: boolean;
  current: string | null;
  activeStudio: string | null;
  deepLinkKey: string | null;
  handledDeepLinkKey: string | null;
}): NightStudioSurface {
  if (input.activeStudio) return "studio";
  if (input.current) return "lesson";
  if (nightStudioDeepLinkPending(input.deepLinkKey, input.handledDeepLinkKey)) return "pending";
  if (input.entered) return "hub";
  return "splash";
}

export function flagshipStudioById(id: string | null | undefined): FlagshipStudioCard | null {
  if (!id) return null;
  return FLAGSHIP_STUDIOS.find((studio) => studio.id === id) ?? null;
}

export function resolveFlagshipStudioId(value: unknown): FlagshipStudioId | null {
  const raw = firstParam(value).replace(/_/g, "-");
  if (!raw) return null;
  return STUDIO_ALIASES[raw] ?? (flagshipStudioById(raw)?.id ?? null);
}

export function resolveNightStudioDeepLink(params: {
  topic?: unknown;
  studio?: unknown;
  module?: unknown;
}): FlagshipStudioCard | null {
  const id = resolveFlagshipStudioId(params.studio)
    ?? resolveFlagshipStudioId(params.module)
    ?? resolveFlagshipStudioId(params.topic);
  return flagshipStudioById(id);
}

export function discoverCodingBasicsHref(now = Date.now()) {
  return {
    pathname: "/night-studio" as const,
    params: { studio: "coding-lab", topic: "coding", module: "coding-lab", ts: String(now) },
  };
}

export const DISCOVER_CODING_BASICS_HREF = discoverCodingBasicsHref(0);
