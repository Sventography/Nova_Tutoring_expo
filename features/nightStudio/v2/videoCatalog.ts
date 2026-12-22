/** Central Night Studio v2 video manifest. PR D can drop in narrated MP4s with zero UI rewiring. */

export type NightStudioCaptionCue = {
  startSec: number;
  endSec: number;
  text: string;
};

export type NightStudioStoryboardBeat = {
  id: string;
  title: string;
  takeaway: string;
};

export type NightStudioVideoLesson = {
  studioId: string;
  lessonId: string;
  title: string;
  /** Path under the CDN base, or a full HTTPS MP4 URL. Empty means storyboard mode. */
  videoPath?: string;
  posterLabel: string;
  captions: NightStudioCaptionCue[];
  storyboard: NightStudioStoryboardBeat[];
  takeaways: readonly [string, string] | readonly [string, string, string];
};

export const NIGHT_STUDIO_VIDEO_BASE_URL_ENV = "EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL";

const LESSONS: readonly NightStudioVideoLesson[] = [
  lesson("learn-to-sing", "Learn to Sing", "Match the pitch", [
    ["Listen first", "Hear the target note before you sing."],
    ["Match the center", "Aim for the middle of the pitch, not the edges."],
    ["Hold it steady", "Keep the tone even through the last beat."],
  ]),
  lesson("guitar-ukulele", "Guitar & Ukulele", "Plant the shape", [
    ["Fret cleanly", "Press just behind the fret, not on top of it."],
    ["Strum in time", "Keep the strumming hand moving with the pulse."],
    ["Switch slowly", "Land the next chord before you speed up."],
  ]),
  lesson("piano", "Piano", "Read, hear, land", [
    ["Find the home note", "Start from a landmark key you can see."],
    ["Hear the interval", "Name the jump before you play it."],
    ["Land the beat", "Place the chord on the pulse, not after it."],
  ]),
  lesson("painting", "Painting & Drawing", "See the structure", [
    ["Pick a focus", "One focal point keeps the study readable."],
    ["Separate values", "Light, middle, and shadow need three distinct steps."],
    ["Mix with intent", "A limited harmony looks more finished than every color."],
  ]),
  lesson("cinematography", "Cinematography", "Light the shot", [
    ["Lock exposure", "Balance aperture, shutter, and ISO as one triangle."],
    ["Shape the key", "The key light decides where the face turns."],
    ["Cover the scene", "Wide, medium, and close shots give the edit choices."],
  ]),
  lesson("screenwriting", "Screenwriting", "Write the turn", [
    ["Open on a want", "The scene needs a person chasing something."],
    ["Show the turn", "A beat changes what the character can do next."],
    ["Keep the page clean", "Action and dialogue each earn their own line."],
  ]),
  lesson("coding-lab", "Coding Lab", "Run a small program", [
    ["Name the job", "Say what the program should do in one line."],
    ["Run a tiny case", "Prove the idea with the smallest input."],
    ["Read the output", "The console tells you what actually happened."],
  ]),
  lesson("astronomy", "Astronomy", "Read the sky", [
    ["Find a landmark", "Start from a bright star you already know."],
    ["Trace the pattern", "A constellation is a shape, not a single point."],
    ["Check the motion", "Planets and moons change place against the stars."],
  ]),
  lesson("anatomy-biology", "Anatomy & Biology", "Inspect the system", [
    ["Name the part", "Identify the structure before you explain it."],
    ["Follow the flow", "Trace what enters, what changes, and what leaves."],
    ["Connect the case", "A symptom points back to the system that failed."],
  ]),
];

function lesson(
  studioId: string,
  title: string,
  posterLabel: string,
  beats: ReadonlyArray<readonly [string, string]>,
): NightStudioVideoLesson {
  const storyboard = beats.map(([beatTitle, takeaway], index) => ({
    id: `${studioId}-beat-${index + 1}`,
    title: beatTitle,
    takeaway,
  }));
  return {
    studioId,
    lessonId: studioId,
    title,
    videoPath: `${studioId}/${studioId}.mp4`,
    posterLabel,
    captions: storyboard.map((beat, index) => ({
      startSec: index * 8,
      endSec: index * 8 + 7.5,
      text: beat.takeaway,
    })),
    storyboard,
    takeaways: [beats[0][1], beats[1][1], beats[2][1]],
  };
}

export const NIGHT_STUDIO_VIDEO_LESSONS: readonly NightStudioVideoLesson[] = LESSONS;

export function nightStudioVideoBaseUrl(
  env?: Record<string, string | undefined>,
): string {
  const raw = String(
    env
      ? (env.EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL ?? "")
      : (typeof process !== "undefined" ? process.env.EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL : "") ?? "",
  ).trim();
  if (!raw) return "";
  if (!/^https:\/\//i.test(raw)) return "";
  return raw.replace(/\/+$/, "");
}

export function isRemoteHttpsMp4(url: string | null | undefined): boolean {
  const value = String(url ?? "").trim();
  return /^https:\/\/[^\s]+$/i.test(value);
}

export function resolveNightStudioVideoUrl(
  lesson: Pick<NightStudioVideoLesson, "videoPath"> | null | undefined,
  env?: Record<string, string | undefined>,
): string | null {
  const path = String(lesson?.videoPath ?? "").trim();
  if (!path) return null;
  if (isRemoteHttpsMp4(path)) return path;
  const base = nightStudioVideoBaseUrl(env);
  if (!base) return null;
  return `${base}/${path.replace(/^\/+/, "")}`;
}

export function lessonVideoEntry(studioId: string, lessonId = studioId): NightStudioVideoLesson | undefined {
  return NIGHT_STUDIO_VIDEO_LESSONS.find((entry) => entry.studioId === studioId && entry.lessonId === lessonId)
    ?? NIGHT_STUDIO_VIDEO_LESSONS.find((entry) => entry.studioId === studioId);
}

export function captionAt(cues: readonly NightStudioCaptionCue[] | undefined, timeSec: number): string | null {
  if (!cues?.length) return null;
  const cue = cues.find((item) => timeSec >= item.startSec && timeSec < item.endSec);
  return cue?.text ?? null;
}

export function formatPlaybackClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function shouldUseStoryboard(videoUrl: string | null | undefined, failed: boolean): boolean {
  return failed || !isRemoteHttpsMp4(videoUrl);
}
