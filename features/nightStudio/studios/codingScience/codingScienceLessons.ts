import type { LessonReviewQuestion } from "../../v2/review";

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
        options: ["Deletes the editor", "Shows what your code printed", "Changes the language"],
        correctIndex: 1,
        explanation: "Run executes the editor and fills the Output box.",
      },
      {
        id: "code-run-2",
        prompt: "If you switch from Python to JavaScript, your Python draft…",
        options: ["Is run in the new language", "Is replaced by its printed output", "Stays saved for when you return"],
        correctIndex: 2,
        explanation: "Each language keeps its own draft until you tap Reset starter.",
      },
      {
        id: "code-run-3",
        prompt: "JavaScript shows text with…",
        options: ["print(42)", "log.console(42)", "console.log(\"like this\")"],
        correctIndex: 2,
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
        options: ["You want to skip Output", "You want to hide the editor", "You are stuck on the challenge"],
        correctIndex: 2,
        explanation: "The hint stays hidden until you ask for it.",
      },
      {
        id: "code-debug-2",
        prompt: "A missing Python colon usually means…",
        options: ["The variable needs quotes", "The output needs a semicolon", "The loop header is incomplete"],
        correctIndex: 2,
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
        options: ["Award 100 points", "Ask you to pick a challenge first", "Switch to SQL"],
        correctIndex: 1,
        explanation: "The lab needs a challenge before it can grade your code.",
      },
      {
        id: "code-ch-2",
        prompt: "Color preview is for…",
        options: ["Running a second copy of the editor", "Seeing keywords in color without editing", "Opening a new studio"],
        correctIndex: 1,
        explanation: "Edit and Color preview are two views of the same code.",
      },
      {
        id: "code-ch-3",
        prompt: "Reset starter…",
        options: ["Deletes your points", "Clears every language", "Puts the original starter code back"],
        correctIndex: 2,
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
        options: ["A single planet", "A short line of three stars", "A Moon phase"],
        correctIndex: 1,
        explanation: "The belt is a pattern of stars, not one object.",
      },
      {
        id: "astro-con-2",
        prompt: "Connect the Stars asks you to…",
        options: ["Tap stars in order to light the gold lines", "Change the telescope size", "Switch to another season"],
        correctIndex: 0,
        explanation: "Each correct tap lights the next line.",
      },
      {
        id: "astro-con-3",
        prompt: "Southern sky is…",
        options: ["A brightness class", "A telescope setting", "A season chip for southern constellations"],
        correctIndex: 2,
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
        options: ["Has the longest day", "Takes longer to go around the Sun", "Has the greatest surface gravity"],
        correctIndex: 1,
        explanation: "The farther planet has the longer year.",
      },
      {
        id: "astro-pl-3",
        prompt: "Guess Your Weight talks about…",
        options: ["How heavy a person would feel on that world", "Mass lost during the flight", "Its orbital speed"],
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
        options: ["Always a solar eclipse", "About fully lit", "Half lit"],
        correctIndex: 1,
        explanation: "Full Moon means the near side is fully lit.",
      },
      {
        id: "astro-moon-2",
        prompt: "A solar eclipse can happen at…",
        options: ["Full Moon near a node", "First quarter near a node", "New Moon when tilt is near 0"],
        correctIndex: 2,
        explanation: "New Moon plus a lined-up tilt is the solar eclipse setup.",
      },
      {
        id: "astro-moon-3",
        prompt: "Phase Match asks you to…",
        options: ["Rename a constellation", "Move the day slider to the target phase", "Change the orbit tilt alone"],
        correctIndex: 1,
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
        options: ["Only the lungs", "Only a cell wall", "The skeleton"],
        correctIndex: 2,
        explanation: "Bones is the plain name for the skeletal layer.",
      },
      {
        id: "anat-body-2",
        prompt: "Health note stays hidden until you…",
        options: ["Finish every mystery case", "Switch to a different layer", "Tap to open it"],
        correctIndex: 2,
        explanation: "The summary stays short until you ask for more.",
      },
      {
        id: "anat-body-3",
        prompt: "Body Part Hunt asks you to…",
        options: ["Tap the named part on the map", "Select a different layer at random", "Name the organ system alone"],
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
        options: ["Ribosome", "Cell membrane", "Mitochondrion"],
        correctIndex: 2,
        explanation: "Mitochondria release energy the cell can use.",
      },
      {
        id: "anat-cell-2",
        prompt: "DNA is stored in the…",
        options: ["Nucleus", "Golgi apparatus", "Lysosome"],
        correctIndex: 0,
        explanation: "The nucleus holds the cell's DNA.",
      },
      {
        id: "anat-cell-3",
        prompt: "Cell Match asks you to…",
        options: ["Group parts by size", "Pick the part that does the named job", "List the layers in order"],
        correctIndex: 1,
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
        options: ["Show every hint and the answer at once", "Close the case", "Let you try again or ask for a hint"],
        correctIndex: 2,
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
        options: ["All done for now! Come back later to review.", "A new card immediately", "The same card on every turn"],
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


export function nextCodingScienceLessonId(lessons: readonly CodingScienceStudioLesson[], currentId: string): string | null {
  const index = lessons.findIndex((lesson) => lesson.id === currentId);
  if (index < 0 || index >= lessons.length - 1) return null;
  return lessons[index + 1].id;
}
