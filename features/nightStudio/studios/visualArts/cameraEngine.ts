/** Pure cinematography & photography math. No React Native imports. */

export const APERTURES = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22] as const;
export const SHUTTERS = [1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4] as const;
export const ISOS = [100, 200, 400, 800, 1600, 3200, 6400, 12800] as const;

export type LightingSetupId = "rembrandt" | "butterfly" | "split" | "threePoint" | "chiaroscuro";
export type ShotTypeId = "ECU" | "CU" | "MCU" | "MS" | "WS" | "OTS" | "dutch" | "low" | "high";

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export function nearestStop<T extends number>(value: number, stops: readonly T[]): T {
  let best = stops[0];
  let bestDist = Math.abs(value - best);
  for (const stop of stops) {
    const dist = Math.abs(value - stop);
    if (dist < bestDist) {
      best = stop;
      bestDist = dist;
    }
  }
  return best;
}

/** Camera EV: log2(N² / t) − log2(ISO / 100). Lower EV means more light. */
export function exposureValue(aperture: number, shutterSeconds: number, iso: number) {
  const n = Math.max(0.7, aperture);
  const t = Math.max(1 / 8000, shutterSeconds);
  const sensitivity = Math.max(25, iso);
  return Math.log2((n * n) / t) - Math.log2(sensitivity / 100);
}

/**
 * Meter in stops, clamped to −3…+3.
 * Positive = overexposed (camera EV lower than the scene).
 */
export function exposureMeter(cameraEv: number, sceneEv: number) {
  return clamp(sceneEv - cameraEv, -3, 3);
}

export function formatAperture(n: number) {
  return `f/${n % 1 === 0 ? n.toFixed(0) : n.toFixed(1)}`;
}

export function formatShutter(seconds: number) {
  if (seconds >= 1) return `${seconds}s`;
  return `1/${Math.round(1 / seconds)}s`;
}

export function formatEv(ev: number) {
  return `${ev >= 0 ? "" : "−"}${Math.abs(ev).toFixed(1)} EV`;
}

/** Keep EV constant when one control changes. */
export function equivalentShutter(
  fromAperture: number,
  fromShutter: number,
  fromIso: number,
  toAperture: number,
  toIso: number,
) {
  return fromShutter * ((toAperture * toAperture) / (fromAperture * fromAperture)) * (fromIso / toIso);
}

export function equivalentIso(
  fromAperture: number,
  fromShutter: number,
  fromIso: number,
  toAperture: number,
  toShutter: number,
) {
  return fromIso * ((toAperture * toAperture) / (fromAperture * fromAperture)) * (fromShutter / toShutter);
}

export function equivalentAperture(
  fromAperture: number,
  fromShutter: number,
  fromIso: number,
  toShutter: number,
  toIso: number,
) {
  const next = fromAperture * Math.sqrt((toShutter / fromShutter) * (toIso / fromIso));
  return next;
}

export function exposuresAreEquivalent(
  a: { aperture: number; shutter: number; iso: number },
  b: { aperture: number; shutter: number; iso: number },
  tolerance = 0.08,
) {
  return Math.abs(exposureValue(a.aperture, a.shutter, a.iso) - exposureValue(b.aperture, b.shutter, b.iso)) <= tolerance;
}

export function depthOfFieldRating(aperture: number) {
  // f/1.4 → shallow (~12), f/22 → deep (~96)
  const t = (Math.log2(clamp(aperture, 1.4, 22)) - Math.log2(1.4)) / (Math.log2(22) - Math.log2(1.4));
  return Math.round(12 + t * 84);
}

export function backgroundBlurPx(aperture: number) {
  return Math.round(clamp(18 - Math.log2(clamp(aperture, 1.4, 22)) * 4.2, 0, 18));
}

export function motionBlurRating(shutterSeconds: number) {
  // 1/4000 freeze ~4, 4s heavy smear ~98
  const t = (Math.log2(clamp(shutterSeconds, 1 / 4000, 4)) - Math.log2(1 / 4000)) / (Math.log2(4) - Math.log2(1 / 4000));
  return Math.round(4 + t * 94);
}

export function noiseRating(iso: number) {
  const t = (Math.log2(clamp(iso, 100, 12800)) - Math.log2(100)) / (Math.log2(12800) - Math.log2(100));
  return Math.round(t * 100);
}

export type ExposureChallenge = {
  id: string;
  title: string;
  brief: string;
  sceneEv: number;
  teach: string;
  check: (settings: { aperture: number; shutter: number; iso: number; meter: number }) => boolean;
};

export const EXPOSURE_CHALLENGES: ExposureChallenge[] = [
  {
    id: "night-runner",
    title: "Freeze a night street runner",
    brief: "Scene EV 4. Freeze the runner without blowing out the shop lights.",
    sceneEv: 4,
    teach: "Night action needs a fast shutter and a wide aperture or higher ISO. Stay within half a stop of EV 4 and keep highlights from clipping.",
    check: ({ shutter, meter }) => shutter <= 1 / 250 && meter >= -0.5 && meter <= 0.35,
  },
  {
    id: "portrait-bokeh",
    title: "Isolate a portrait",
    brief: "Scene EV 10. Keep the face sharp and the background creamy. Use a shutter of 1/60s or faster so the face stays still.",
    sceneEv: 10,
    teach: "Open the aperture to f/2.8 or wider, keep the shutter at 1/60s or faster, then drop ISO so the meter stays honest.",
    check: ({ aperture, meter, shutter }) => aperture <= 2.8 && Math.abs(meter) <= 0.5 && shutter <= 1 / 60,
  },
  {
    id: "deep-landscape",
    title: "Hold a deep landscape",
    brief: "Scene EV 14. Keep foreground and ridge sharp.",
    sceneEv: 14,
    teach: "Stop down to f/11 or smaller. If the shutter gets slow, brace the camera or raise ISO only as far as the grain allows.",
    check: ({ aperture, meter }) => aperture >= 11 && Math.abs(meter) <= 0.5,
  },
  {
    id: "silk-water",
    title: "Silk the waterfall",
    brief: "Scene EV 11. Stretch the water without clipping the foam.",
    sceneEv: 11,
    teach: "A slow shutter (1/8s or longer) smears water. Stop down and keep ISO low so the whites survive.",
    check: ({ shutter, meter, iso }) => shutter >= 1 / 8 && meter <= 0.35 && meter >= -0.6 && iso <= 200,
  },
];

export function challengeById(challengeId: string) {
  return EXPOSURE_CHALLENGES.find((item) => item.id === challengeId) ?? EXPOSURE_CHALLENGES[0];
}

export function sceneEvForChallenge(challengeId: string) {
  return challengeById(challengeId).sceneEv;
}

export type ChallengeUiState = {
  challengeId: string;
  sceneEv: number;
  challengeResult: string;
};

export function selectExposureChallenge(challengeId: string): ChallengeUiState {
  const challenge = challengeById(challengeId);
  return { challengeId: challenge.id, sceneEv: challenge.sceneEv, challengeResult: "" };
}

export function clearChallengeResult(state: ChallengeUiState): ChallengeUiState {
  return { ...state, challengeResult: "" };
}

export function exposurePlainStatus(meter: number) {
  if (meter > 0.45) return "Your exposure: a little too bright";
  if (meter < -0.45) return "Your exposure: a little too dark";
  return "Your exposure: just right";
}

export function challengeFeedback(ok: boolean, meter: number) {
  if (ok) return "Nice shot!";
  if (meter > 0.45) return "Not yet. Your photo is too bright…";
  if (meter < -0.45) return "Not yet. Your photo is too dark…";
  return "Not yet. Adjust the camera settings and try again.";
}

export function verifyChallenge(
  challengeId: string,
  settings: { aperture: number; shutter: number; iso: number },
) {
  const challenge = EXPOSURE_CHALLENGES.find((item) => item.id === challengeId);
  if (!challenge) {
    return { ok: false, meter: 0, ev: 0, teach: "Unknown challenge.", title: "" };
  }
  const ev = exposureValue(settings.aperture, settings.shutter, settings.iso);
  const meter = exposureMeter(ev, challenge.sceneEv);
  const ok = challenge.check({ ...settings, meter });
  return { ok, meter, ev, teach: challenge.teach, title: challenge.title, brief: challenge.brief };
}

export type LightingSetup = {
  id: LightingSetupId;
  name: string;
  keyAngle: string;
  fill: string;
  mood: string;
  key: { x: number; y: number };
  fillPos: { x: number; y: number } | null;
  rim: { x: number; y: number } | null;
};

export const LIGHTING_SETUPS: LightingSetup[] = [
  {
    id: "rembrandt",
    name: "Rembrandt",
    keyAngle: "45° camera-left, slightly high",
    fill: "Soft fill camera-right, about 2–4 stops under key",
    mood: "A small triangle of light on the shadow cheek. Classic, sculpted, humane.",
    key: { x: 0.22, y: 0.28 },
    fillPos: { x: 0.78, y: 0.42 },
    rim: null,
  },
  {
    id: "butterfly",
    name: "Butterfly / Paramount",
    keyAngle: "On axis, high above the lens",
    fill: "Reflector or fill from below the lens",
    mood: "A butterfly shadow under the nose. Glamour, symmetry, beauty lighting.",
    key: { x: 0.5, y: 0.12 },
    fillPos: { x: 0.5, y: 0.78 },
    rim: null,
  },
  {
    id: "split",
    name: "Split",
    keyAngle: "90° to camera, one side only",
    fill: "Little or no fill",
    mood: "Half the face falls away. Duality, secrecy, graphic drama.",
    key: { x: 0.08, y: 0.4 },
    fillPos: null,
    rim: null,
  },
  {
    id: "threePoint",
    name: "3-Point Key / Fill / Rim",
    keyAngle: "Key 30–45° off axis",
    fill: "Fill opposite the key, rim behind the subject",
    mood: "Readable interview light. Separation from the background without losing the face.",
    key: { x: 0.24, y: 0.3 },
    fillPos: { x: 0.76, y: 0.4 },
    rim: { x: 0.62, y: 0.12 },
  },
  {
    id: "chiaroscuro",
    name: "Chiaroscuro / Film Noir",
    keyAngle: "Hard key, low fill, practicals in frame",
    fill: "Very weak fill, 8:1 or steeper",
    mood: "Pools of light, long shadows, moral ambiguity. Noir lives in the falloff.",
    key: { x: 0.18, y: 0.22 },
    fillPos: { x: 0.86, y: 0.55 },
    rim: { x: 0.7, y: 0.18 },
  },
];

export function lightingById(id: LightingSetupId) {
  return LIGHTING_SETUPS.find((setup) => setup.id === id) ?? LIGHTING_SETUPS[0];
}

/** Key-to-fill ratio from stop difference. 1 stop = 2:1, 2 stops = 4:1. */
export function keyToFillRatio(keyStops: number, fillStops: number) {
  const delta = Math.max(0, keyStops - fillStops);
  const ratio = 2 ** delta;
  return {
    stops: Number(delta.toFixed(2)),
    ratio,
    label: `${ratio % 1 === 0 ? ratio.toFixed(0) : ratio.toFixed(1)}:1`,
  };
}

export function lightingMood(setupId: LightingSetupId, keyStops: number, fillStops: number) {
  const setup = lightingById(setupId);
  const ratio = keyToFillRatio(keyStops, fillStops);
  let contrast = "balanced";
  if (ratio.ratio >= 8) contrast = "hard / noir";
  else if (ratio.ratio >= 4) contrast = "dramatic";
  else if (ratio.ratio <= 1.5) contrast = "flat / beauty";
  return {
    setup,
    ratio,
    contrast,
    breakdown: `${setup.name}: ${setup.mood} Current key-to-fill is ${ratio.label} (${ratio.stops} stops), which reads as ${contrast}.`,
    plainRatio: lightingRatioCopy(keyStops, fillStops),
  };
}

export function lightingRatioCopy(keyStops: number, fillStops: number) {
  const ratio = keyToFillRatio(keyStops, fillStops);
  const times = ratio.ratio % 1 === 0 ? ratio.ratio.toFixed(0) : ratio.ratio.toFixed(1);
  let mood = "balanced";
  if (ratio.ratio >= 8) mood = "very dramatic";
  else if (ratio.ratio >= 4) mood = "dramatic";
  else if (ratio.ratio <= 1.5) mood = "soft and even";
  return `Main light is ${times}× brighter than the fill light · ${mood}`;
}

export type LightTheFaceRound = {
  id: LightingSetupId;
  prompt: string;
  choices: LightingSetupId[];
};

export const LIGHT_THE_FACE_ROUNDS: LightTheFaceRound[] = [
  {
    id: "rembrandt",
    prompt: "A small triangle of light sits on the shadow cheek.",
    choices: ["rembrandt", "butterfly", "split", "threePoint"],
  },
  {
    id: "butterfly",
    prompt: "A butterfly-shaped shadow sits under the nose.",
    choices: ["butterfly", "rembrandt", "split", "chiaroscuro"],
  },
  {
    id: "split",
    prompt: "Half the face falls away into darkness.",
    choices: ["split", "threePoint", "butterfly", "rembrandt"],
  },
  {
    id: "chiaroscuro",
    prompt: "Hard pools of light, long shadows, almost no fill.",
    choices: ["chiaroscuro", "threePoint", "split", "rembrandt"],
  },
];

export function gradeLightTheFace(roundId: LightingSetupId, picked: LightingSetupId) {
  return picked === roundId;
}

export type ShotType = {
  id: ShotTypeId;
  name: string;
  frame: string;
  use: string;
};

export const SHOT_TYPES: ShotType[] = [
  { id: "ECU", name: "Extreme close-up", frame: "Eyes, mouth, or a single detail fills the frame.", use: "Emotion or a plot object the audience must not miss." },
  { id: "CU", name: "Close-up", frame: "Face from chin to forehead.", use: "Reaction, decision, intimacy." },
  { id: "MCU", name: "Medium close-up", frame: "Chest up.", use: "Dialogue coverage that still holds the eyes." },
  { id: "MS", name: "Medium shot", frame: "Waist up.", use: "Gesture plus face — the workhorse of conversation." },
  { id: "WS", name: "Wide shot", frame: "Full figure in the space.", use: "Geography, isolation, entrances." },
  { id: "OTS", name: "Over-the-shoulder", frame: "Foreground shoulder, subject beyond.", use: "Conversation geography and power." },
  { id: "dutch", name: "Dutch angle", frame: "Horizon tilted off level.", use: "Unease. Use sparingly or it becomes a tic." },
  { id: "low", name: "Low angle", frame: "Camera below the eyeline, looking up.", use: "Power, threat, monumentality." },
  { id: "high", name: "High angle", frame: "Camera above, looking down.", use: "Vulnerability, overview, judgment." },
];

export function shotById(id: ShotTypeId) {
  return SHOT_TYPES.find((shot) => shot.id === id) ?? SHOT_TYPES[0];
}

export function shotTypeLabel(id: ShotTypeId) {
  const shot = shotById(id);
  if (id === "MS") return "Medium";
  if (id === "WS") return "Wide";
  if (id === "OTS") return "Over the shoulder";
  if (id === "dutch") return "Tilted";
  return shot.name;
}

export type StoryboardShot = {
  id: string;
  type: ShotTypeId;
  action: string;
};

export function critiqueStoryboard(shots: StoryboardShot[]) {
  const notes: string[] = [];
  if (shots.length === 0) {
    return { score: 0, notes: ["Add at least a wide for geography and a closer shot for emotion."] };
  }
  const types = shots.map((shot) => shot.type);
  const hasWide = types.includes("WS");
  const hasClose = types.some((type) => type === "CU" || type === "ECU" || type === "MCU");
  const dutchCount = types.filter((type) => type === "dutch").length;
  if (!hasWide) notes.push("No wide shot yet. The audience needs to know where bodies are.");
  if (!hasClose) notes.push("No close coverage. Give the scene a face beat.");
  if (dutchCount > 1) notes.push("More than one Dutch angle starts to feel like a habit, not a choice.");
  if (shots.length >= 3 && types[0] !== "WS" && types[0] !== "MS") {
    notes.push("Opening on an extreme close-up can work, but only if the first wide arrives soon after.");
  }
  const coverage = (hasWide ? 35 : 10) + (hasClose ? 35 : 10) + Math.min(30, shots.length * 6);
  const penalty = dutchCount > 1 ? 12 : 0;
  if (notes.length === 0) notes.push("Coverage has geography and a face. Now check that each cut changes information, not just size.");
  return { score: clamp(coverage - penalty, 0, 100), notes };
}

export function buildFrameCritiquePrompt(shots: StoryboardShot[]) {
  const lines = shots.map((shot, i) => `${i + 1}. ${shot.type} — ${shot.action || "no action written"}`);
  return [
    "You are a Night Studio cinematography mentor. Critique this student shot list in 5 short sentences.",
    "Talk about coverage, eyelines, and whether each cut earns new information.",
    lines.join("\n") || "The shot list is empty.",
  ].join("\n");
}
