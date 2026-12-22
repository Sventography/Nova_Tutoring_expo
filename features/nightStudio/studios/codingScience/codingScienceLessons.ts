import type { LessonReviewQuestion } from "../../v2/LessonFlowShell";
import { lessonVideoEntry, resolveNightStudioVideoUrl } from "../../v2/videoCatalog";

export type CodingScienceStudioId = "coding-lab" | "astronomy" | "anatomy-biology";

export type CodingScienceStudioLesson = {
  id: string;
  title: string;
  missionPrompt: string;
  takeaways: readonly [string, string] | readonly [string, string, string];
  reviewQuestions: LessonReviewQuestion[];
};

export const CODING_LAB_LESSONS: readonly CodingScienceStudioLesson[] = [
  {
    id: "run",
    title: "Write and run",
    missionPrompt: "Pick a language, write a line, then tap Run and read Output.",
    takeaways: [
      "Each language has its own way to show a result.",
      "Output shows what the program printed.",
      "Switching languages keeps the code you already wrote.",
    ],
    reviewQuestions: [
      {
        id: "code-run-1",
        prompt: "What does Run do?",
        options: ["Shows what your code printed", "Deletes the editor", "Changes the language"],
        correctIndex: 0,
        explanation: "Run executes the editor and fills the Output box.",
      },
      {
        id: "code-run-2",
        prompt: "If you switch from Python to JavaScript, your Python draft…",
        options: ["Stays saved for when you return", "Is wiped forever", "Becomes a Moon phase"],
        correctIndex: 0,
        explanation: "Each language keeps its own draft until you tap Reset starter.",
      },
      {
        id: "code-run-3",
        prompt: "JavaScript shows text with…",
        options: ['console.log("like this")', "A telescope slider", "A body-layer chip"],
        correctIndex: 0,
        explanation: "console.log is how JavaScript prints to Output.",
      },
    ],
  },
  {
    id: "debug",
    title: "Fix a bug",
    missionPrompt: "Open a Fix the bug challenge, use Show hint if needed, then Check my answer.",
    takeaways: [
      "A hint points at the line that needs work.",
      "Change one thing, then run again.",
      "The check passes when Output matches.",
    ],
    reviewQuestions: [
      {
        id: "code-debug-1",
        prompt: "Show hint is useful when…",
        options: ["You are stuck on the challenge", "You want to skip Output", "You want to hide the editor"],
        correctIndex: 0,
        explanation: "The hint stays hidden until you ask for it.",
      },
      {
        id: "code-debug-2",
        prompt: "A missing Python colon usually means…",
        options: ["The loop header is incomplete", "The Moon is full", "The cell wall is open"],
        correctIndex: 0,
        explanation: "Python block headers end with a colon.",
      },
      {
        id: "code-debug-3",
        prompt: "After a failed check, the best next step is…",
        options: ["Change one thing and try again", "Delete every language", "Close the studio"],
        correctIndex: 0,
        explanation: "Small fixes are easier to read than rewriting everything.",
      },
    ],
  },
  {
    id: "challenges",
    title: "Earn challenge points",
    missionPrompt: "Pick a Try it challenge from the menu, then Check my answer.",
    takeaways: [
      "The Challenge menu sits at the top of the editor.",
      "Pick a challenge before you check.",
      "A correct check adds points.",
    ],
    reviewQuestions: [
      {
        id: "code-ch-1",
        prompt: "If no challenge is selected, Check my answer should…",
        options: ["Ask you to pick a challenge first", "Award 100 points", "Switch to SQL"],
        correctIndex: 0,
        explanation: "The lab needs a challenge before it can grade your code.",
      },
      {
        id: "code-ch-2",
        prompt: "Color preview is for…",
        options: ["Seeing keywords in color without editing", "Running a second copy of the editor", "Opening a new studio"],
        correctIndex: 0,
        explanation: "Edit and Color preview are two views of the same code.",
      },
      {
        id: "code-ch-3",
        prompt: "Reset starter…",
        options: ["Puts the original starter code back", "Deletes your points", "Changes the season"],
        correctIndex: 0,
        explanation: "Reset starter restores the starter for the language or challenge.",
      },
    ],
  },
];

export const ASTRONOMY_LESSONS: readonly CodingScienceStudioLesson[] = [
  {
    id: "constellations",
    title: "Connect the stars",
    missionPrompt: "Pick a season, tap a star, then try Connect the Stars.",
    takeaways: [
      "Start from a bright star you already know.",
      "A constellation is a shape, not one point.",
      "Star-name chips make each star easy to tap.",
    ],
    reviewQuestions: [
      {
        id: "astro-con-1",
        prompt: "Orion's belt is…",
        options: ["A short line of three stars", "A single planet", "A Moon phase"],
        correctIndex: 0,
        explanation: "The belt is a pattern of stars, not one object.",
      },
      {
        id: "astro-con-2",
        prompt: "Connect the Stars asks you to…",
        options: ["Tap stars in order to light the gold lines", "Change the telescope size", "Print Python code"],
        correctIndex: 0,
        explanation: "Each correct tap lights the next line.",
      },
      {
        id: "astro-con-3",
        prompt: "Southern sky is…",
        options: ["A season chip for southern constellations", "A coding language", "A body layer"],
        correctIndex: 0,
        explanation: "The Southern Cross lives on the Southern sky chip.",
      },
    ],
  },
  {
    id: "planets",
    title: "Planets and years",
    missionPrompt: "Try a made-up orbit, then play Orbit Race or Guess Your Weight.",
    takeaways: [
      "Earth is 1 AU and takes 1 year.",
      "A farther orbit takes longer.",
      "Weight can change on another world.",
    ],
    reviewQuestions: [
      {
        id: "astro-pl-1",
        prompt: "At 1.0 AU, a planet takes about…",
        options: ["1.0 Earth year to go around the Sun", "1.0 Earth day", "1.0 minute"],
        correctIndex: 0,
        explanation: "Earth's orbit is the 1 AU, 1 year landmark.",
      },
      {
        id: "astro-pl-2",
        prompt: "Orbit Race asks which planet…",
        options: ["Takes longer to go around the Sun", "Has the brightest city sky", "Prints the most code"],
        correctIndex: 0,
        explanation: "The farther planet has the longer year.",
      },
      {
        id: "astro-pl-3",
        prompt: "Guess Your Weight talks about…",
        options: ["How heavy a person would feel on that world", "The Bortle city glow", "A SQL table"],
        correctIndex: 0,
        explanation: "The readout uses plain kilograms, not kg-force.",
      },
    ],
  },
  {
    id: "moon",
    title: "Moon and eclipses",
    missionPrompt: "Slide the Moon day, then match a target phase.",
    takeaways: [
      "The lit part grows, then shrinks, over about 30 days.",
      "The readout names the phase, light, and day.",
      "Eclipses need tilt near 0 at New Moon or Full Moon.",
    ],
    reviewQuestions: [
      {
        id: "astro-moon-1",
        prompt: "A Full Moon is…",
        options: ["About fully lit", "Always a solar eclipse", "A coding error"],
        correctIndex: 0,
        explanation: "Full Moon means the near side is fully lit.",
      },
      {
        id: "astro-moon-2",
        prompt: "A solar eclipse can happen at…",
        options: ["New Moon when tilt is near 0", "Any random afternoon", "Only in Python"],
        correctIndex: 0,
        explanation: "New Moon plus a lined-up tilt is the solar eclipse setup.",
      },
      {
        id: "astro-moon-3",
        prompt: "Phase Match asks you to…",
        options: ["Move the day slider to the target phase", "Rename a constellation", "Check a SQL query"],
        correctIndex: 0,
        explanation: "Slide until the Moon matches the named phase.",
      },
    ],
  },
];

export const ANATOMY_LESSONS: readonly CodingScienceStudioLesson[] = [
  {
    id: "body",
    title: "Look inside the body",
    missionPrompt: "Pick a layer, tap a part, then try Body Part Hunt.",
    takeaways: [
      "Name the part before you explain it.",
      "Health note and How it connects stay behind a tap.",
      "Body Part Hunt asks you to find the named part.",
    ],
    reviewQuestions: [
      {
        id: "anat-body-1",
        prompt: "The Bones layer is for…",
        options: ["The skeleton", "Only the lungs", "Only a cell wall"],
        correctIndex: 0,
        explanation: "Bones is the plain name for the skeletal layer.",
      },
      {
        id: "anat-body-2",
        prompt: "Health note stays hidden until you…",
        options: ["Tap to open it", "Finish every mystery case", "Switch to Astronomy"],
        correctIndex: 0,
        explanation: "The summary stays short until you ask for more.",
      },
      {
        id: "anat-body-3",
        prompt: "Body Part Hunt asks you to…",
        options: ["Tap the named part on the map", "Write a for-loop", "Slide the Moon day"],
        correctIndex: 0,
        explanation: "Read the clue, then tap the matching part.",
      },
    ],
  },
  {
    id: "cell",
    title: "Meet the cell",
    missionPrompt: "Tap a cell part, then try Cell Match.",
    takeaways: [
      "Each gold dot is a cell part with a job.",
      "The summary stays short until you open more.",
      "Cell Match asks which part does the named job.",
    ],
    reviewQuestions: [
      {
        id: "anat-cell-1",
        prompt: "Most of the cell's ATP is made in the…",
        options: ["Mitochondrion", "Femur", "Orion belt"],
        correctIndex: 0,
        explanation: "Mitochondria release energy the cell can use.",
      },
      {
        id: "anat-cell-2",
        prompt: "DNA is stored in the…",
        options: ["Nucleus", "Moon", "CSS rule"],
        correctIndex: 0,
        explanation: "The nucleus holds the cell's DNA.",
      },
      {
        id: "anat-cell-3",
        prompt: "Cell Match asks you to…",
        options: ["Pick the part that does the named job", "Sort planets by year", "Print Nova"],
        correctIndex: 0,
        explanation: "Match the job to the cell part.",
      },
    ],
  },
  {
    id: "cases",
    title: "Solve a mystery case",
    missionPrompt: "Read the clues, choose, and use hints only when you ask.",
    takeaways: [
      "Clues come first. Hints stay hidden until you ask.",
      "Fewer hints earn more points.",
      "Memory cards leave the due pile after you practice them.",
    ],
    reviewQuestions: [
      {
        id: "anat-case-1",
        prompt: "On a first wrong try, the studio should…",
        options: ["Let you try again or ask for a hint", "Show every hint and the answer at once", "Close the case"],
        correctIndex: 0,
        explanation: "Hints stay hidden until you tap Show next hint.",
      },
      {
        id: "anat-case-2",
        prompt: "Solving with fewer hints earns…",
        options: ["More points", "Fewer points", "No score at all"],
        correctIndex: 0,
        explanation: "The bonus shrinks as more hints are revealed.",
      },
      {
        id: "anat-case-3",
        prompt: "When every memory card is done, you should see…",
        options: ["All done for now! Come back later to review.", "A blank crash screen", "A new coding language"],
        correctIndex: 0,
        explanation: "Reviewed cards step out of the due pile until you practice again.",
      },
    ],
  },
];

export function lessonsForCodingScienceStudio(studioId: CodingScienceStudioId): readonly CodingScienceStudioLesson[] {
  if (studioId === "astronomy") return ASTRONOMY_LESSONS;
  if (studioId === "anatomy-biology") return ANATOMY_LESSONS;
  return CODING_LAB_LESSONS;
}

export function codingScienceLessonVideo(studioId: string, lessonId: string) {
  const entry = lessonVideoEntry(studioId, lessonId) ?? lessonVideoEntry(studioId);
  return {
    entry,
    videoUrl: resolveNightStudioVideoUrl(entry),
  };
}

export function nextCodingScienceLessonId(lessons: readonly CodingScienceStudioLesson[], currentId: string): string | null {
  const index = lessons.findIndex((lesson) => lesson.id === currentId);
  if (index < 0 || index >= lessons.length - 1) return null;
  return lessons[index + 1].id;
}
