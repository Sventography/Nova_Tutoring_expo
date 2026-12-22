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
  lesson("painting", "Place the subject", "Move the gold disc", [
    ["Find a power point", "The subject reads clearer off the dead center."],
    ["Set the horizon", "A high or low horizon leaves room for sky or land."],
    ["Lead the eye", "Lines in the picture should walk toward the subject."],
  ], "composition"),
  lesson("painting", "Mix color and light", "Build a small palette", [
    ["Pick a harmony", "A few related colors look more finished than every hue."],
    ["Watch brightness", "Two close values make small text hard to read."],
    ["Step the light", "Highlight, midtone, and shadow need separate jobs."],
  ], "color-light"),
  lesson("painting", "Handle the medium", "Layer with a plan", [
    ["Know the order", "Each medium wants a different first and last layer."],
    ["Respect dry time", "Working too soon lifts the layer underneath."],
    ["Save the accents", "A few sharp notes keep the study from going muddy."],
  ], "medium"),
  lesson("painting", "Look at your own art", "Score, then read", [
    ["Stay on device", "Your photo stays here while you read the notes."],
    ["Score three things", "Composition, light and shadow, and color."],
    ["Pick one fix", "Change the biggest issue before polishing detail."],
  ], "critique"),
  lesson("cinematography", "Cinematography", "Light the shot", [
    ["Lock exposure", "Balance aperture, shutter, and ISO as one triangle."],
    ["Shape the key", "The key light decides where the face turns."],
    ["Cover the scene", "Wide, medium, and close shots give the edit choices."],
  ]),
  lesson("cinematography", "Balance the exposure", "Read the brightness", [
    ["Match the scene", "Aperture, shutter, and ISO work as one team."],
    ["Watch the meter", "A little too bright or too dark is the first clue."],
    ["Name the trade", "More background blur usually wants a wider opening."],
  ], "exposure"),
  lesson("cinematography", "Light the face", "Place the main light", [
    ["Find the shadow", "The shadow shape tells you where the light sits."],
    ["Add a fill", "A weaker second light keeps the dark side readable."],
    ["Match the mood", "A bigger gap between lights feels more dramatic."],
  ], "lighting"),
  lesson("cinematography", "Cover the scene", "Build a shot list", [
    ["Show the place", "A wide shot tells the audience where bodies are."],
    ["Show the face", "A closer shot carries the feeling of the scene."],
    ["Change the news", "Each cut should add information, not just a new size."],
  ], "shots"),
  lesson("screenwriting", "Screenwriting", "Write the turn", [
    ["Open on a want", "The scene needs a person chasing something."],
    ["Show the turn", "A beat changes what the character can do next."],
    ["Keep the page clean", "Action and dialogue each earn their own line."],
  ]),
  lesson("screenwriting", "Order the story", "Spread beginning, middle, end", [
    ["Start with a want", "The opening shows who wants what."],
    ["Give the middle room", "Most of the trouble belongs in the middle."],
    ["Land the change late", "The big turn should arrive after pressure builds."],
  ], "beats"),
  lesson("screenwriting", "Format the page", "Keep each line in its lane", [
    ["Open with place", "A scene heading tells where and when we are."],
    ["Give talk its line", "Dialogue sits under the speaker's name."],
    ["Keep action short", "Picture lines stay lean so the page stays readable."],
  ], "page"),
  lesson("screenwriting", "Change the character", "Want versus need", [
    ["Name the want", "The want is the goal the character can say out loud."],
    ["Name the need", "The need is the truth they still have to learn."],
    ["Show the cost", "The ending should not match the starting mood."],
  ], "arc"),
  lesson("coding-lab", "Coding Lab", "Run a small program", [
    ["Name the job", "Say what the program should do in one line."],
    ["Run a tiny case", "Prove the idea with the smallest input."],
    ["Read the output", "The console tells you what actually happened."],
  ]),
  lesson("coding-lab", "Write and run", "See what the code does", [
    ["Pick a language", "Each language has its own way to show a result."],
    ["Tap Run", "The Output box shows what the program printed."],
    ["Keep your draft", "Switching languages saves the code you already wrote."],
  ], "run"),
  lesson("coding-lab", "Fix a bug", "Change one thing", [
    ["Read the hint", "A short hint points at the line that needs work."],
    ["Change one line", "Fix one thing, then run again."],
    ["Check the answer", "The challenge passes when the output matches."],
  ], "debug"),
  lesson("coding-lab", "Earn challenge points", "Try it, then check", [
    ["Pick a challenge", "The prompt sits under the Challenge menu."],
    ["Use a hint if stuck", "Show hint stays hidden until you ask."],
    ["Watch the streak", "A correct check adds points and grows the streak."],
  ], "challenges"),
  lesson("astronomy", "Astronomy", "Read the sky", [
    ["Find a landmark", "Start from a bright star you already know."],
    ["Trace the pattern", "A constellation is a shape, not a single point."],
    ["Check the motion", "Planets and moons change place against the stars."],
  ]),
  lesson("astronomy", "Connect the stars", "Tap the pattern", [
    ["Pick a season", "Winter, Spring, Summer, Fall, or the Southern sky."],
    ["Tap a star", "Star names sit under the map so they are easy to hit."],
    ["Connect in order", "Each correct tap lights the next gold line."],
  ], "constellations"),
  lesson("astronomy", "Planets and years", "Farther means longer", [
    ["Earth is 1 AU", "One trip around the Sun takes one Earth year."],
    ["Farther is slower", "A larger orbit takes more than one year."],
    ["Weight can change", "The same person can feel lighter or heavier on another world."],
  ], "planets"),
  lesson("astronomy", "Moon and eclipses", "Watch the lit face", [
    ["Slide the day", "The Moon's lit part grows, then shrinks, over about 30 days."],
    ["Name the phase", "A friendly readout tells the phase, light, and day."],
    ["Watch the tilt", "Eclipses need tilt near 0 at New Moon or Full Moon."],
  ], "moon"),
  lesson("anatomy-biology", "Anatomy & Biology", "Inspect the system", [
    ["Name the part", "Identify the structure before you explain it."],
    ["Follow the flow", "Trace what enters, what changes, and what leaves."],
    ["Connect the case", "A symptom points back to the system that failed."],
  ]),
  lesson("anatomy-biology", "Look inside the body", "Tap a body part", [
    ["Pick a layer", "Bones, Muscles, Heart & blood, and the other layers."],
    ["Tap a part", "The summary tells what the part is and what it does."],
    ["Hunt the part", "Read the clue, then tap the matching part on the map."],
  ], "body"),
  lesson("anatomy-biology", "Meet the cell", "Match the job", [
    ["Open the cell map", "Each gold dot is a part with its own job."],
    ["Read the summary", "Health note and How it connects stay behind a tap."],
    ["Match the job", "Pick the cell part that does the named job."],
  ], "cell"),
  lesson("anatomy-biology", "Solve a mystery case", "Use clues, not spoilers", [
    ["Read every clue", "The clues come first. Hints stay hidden until you ask."],
    ["Fewer hints score more", "Solving with little help earns the bigger bonus."],
    ["Review later", "Memory cards leave the due pile after you practice them."],
  ], "cases"),
];

function lesson(
  studioId: string,
  title: string,
  posterLabel: string,
  beats: ReadonlyArray<readonly [string, string]>,
  lessonId = studioId,
): NightStudioVideoLesson {
  const storyboard = beats.map(([beatTitle, takeaway], index) => ({
    id: `${studioId}-${lessonId}-beat-${index + 1}`,
    title: beatTitle,
    takeaway,
  }));
  return {
    studioId,
    lessonId,
    title,
    videoPath: `${studioId}/${lessonId}.mp4`,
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
