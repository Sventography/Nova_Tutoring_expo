import type { LessonReviewQuestion } from "../../v2/LessonFlowShell";
import { lessonVideoEntry, resolveNightStudioVideoUrl } from "../../v2/videoCatalog";
import type { VisualArtsStudioId } from "./registry";

export type VisualArtsStudioLesson = {
  id: string;
  title: string;
  missionPrompt: string;
  takeaways: readonly [string, string] | readonly [string, string, string];
  reviewQuestions: LessonReviewQuestion[];
};

export const PAINTING_LESSONS: readonly VisualArtsStudioLesson[] = [
  {
    id: "composition",
    title: "Place the subject",
    missionPrompt: "Drag the gold disc onto a strong spot, then check the Overall score.",
    takeaways: [
      "One focal point keeps the study readable.",
      "A high or low horizon leaves room for sky or land.",
      "Lines should walk the eye toward the subject.",
    ],
    reviewQuestions: [
      {
        id: "paint-comp-1",
        prompt: "Where does a subject usually feel most awake?",
        options: ["Near a rule-of-thirds crossing", "Jammed into a corner", "Stuck on the exact center every time"],
        correctIndex: 0,
        explanation: "A thirds crossing gives the eye a clear landing place.",
      },
      {
        id: "paint-comp-2",
        prompt: "What does the Overall score summarize?",
        options: ["How well the subject, balance, and horizon work together", "How many colors you used", "How long you spent drawing"],
        correctIndex: 0,
        explanation: "Overall is the big picture. Detailed scores sit behind the toggle.",
      },
      {
        id: "paint-comp-3",
        prompt: "Leading lines help when they…",
        options: ["Point toward the subject", "Scatter away from the subject", "Cover the whole canvas"],
        correctIndex: 0,
        explanation: "Lines earn their place when they walk the eye to the focal point.",
      },
    ],
  },
  {
    id: "color-light",
    title: "Mix color and light",
    missionPrompt: "Build a small color harmony, then light the sphere and read the value steps.",
    takeaways: [
      "A few related colors look more finished.",
      "Close brightness makes small text hard to read.",
      "Front light keeps the shadow soft and flat.",
    ],
    reviewQuestions: [
      {
        id: "paint-color-1",
        prompt: "Split complementary means…",
        options: ["A base color plus the two neighbors of its opposite", "Every color on the wheel", "Only black and white"],
        correctIndex: 0,
        explanation: "Split complementary uses the base and the two hues beside the opposite.",
      },
      {
        id: "paint-color-2",
        prompt: "If two colors are close in brightness, small text is…",
        options: ["Hard to read", "Always sharper", "Required for body copy"],
        correctIndex: 0,
        explanation: "Those pairs work as bold accents, not as small text.",
      },
      {
        id: "paint-color-3",
        prompt: "Front light usually makes the shadow…",
        options: ["Soft and flat", "A hard black stripe", "Brighter than the highlight"],
        correctIndex: 0,
        explanation: "Front light flattens form. That softer shadow is expected.",
      },
    ],
  },
  {
    id: "medium",
    title: "Handle the medium",
    missionPrompt: "Put the four layering steps in order, then answer the quick check.",
    takeaways: [
      "Each medium wants its own layer order.",
      "Working too soon can lift the layer below.",
      "A few sharp accents keep the study clear.",
    ],
    reviewQuestions: [
      {
        id: "paint-med-1",
        prompt: "Oil painting usually puts more oil…",
        options: ["In each later layer", "Only in the first thin wash", "Nowhere — every layer stays identical"],
        correctIndex: 0,
        explanation: "Later oil layers carry more oil so the film can move as it cures.",
      },
      {
        id: "paint-med-2",
        prompt: "Watercolor highlights usually come from…",
        options: ["The reserved paper", "Thick oil white", "Charcoal dust"],
        correctIndex: 0,
        explanation: "Transparent watercolor keeps the paper as the light.",
      },
      {
        id: "paint-med-3",
        prompt: "After blending charcoal, form comes back when you…",
        options: ["Redraw a few sharp dark accents", "Blend every edge again", "Spray fixative immediately"],
        correctIndex: 0,
        explanation: "Accents put the drawing back in focus after a blended mass.",
      },
    ],
  },
  {
    id: "critique",
    title: "Look at your own art",
    missionPrompt: "Score composition, light and shadow, and color, then get feedback.",
    takeaways: [
      "Your photo stays on this device.",
      "Score the three big jobs first.",
      "Fix the largest issue before polishing.",
    ],
    reviewQuestions: [
      {
        id: "paint-crit-1",
        prompt: "When you upload a photo for feedback, the photo…",
        options: ["Stays on this device", "Is posted to a public gallery", "Is emailed to a stranger"],
        correctIndex: 0,
        explanation: "The photo is only for you to look at while you read the notes.",
      },
      {
        id: "paint-crit-2",
        prompt: "The three scores to set are…",
        options: ["Composition, light and shadow, and color", "Price, likes, and speed", "Only the frame size"],
        correctIndex: 0,
        explanation: "Those three jobs cover how the picture is built.",
      },
      {
        id: "paint-crit-3",
        prompt: "Local mentor notes are labeled…",
        options: ["Your art mentor", "Mentor + Ask", "Unknown sender"],
        correctIndex: 0,
        explanation: "Mentor + Ask appears only when the online mentor actually answered.",
      },
    ],
  },
];

export const CINEMA_LESSONS: readonly VisualArtsStudioLesson[] = [
  {
    id: "exposure",
    title: "Balance the exposure",
    missionPrompt: "Match the challenge brightness, then check the four exposure shots.",
    takeaways: [
      "Aperture, shutter, and ISO work as one team.",
      "The meter says too bright, just right, or too dark.",
      "A portrait isolate wants a still shutter of 1/60s or faster.",
    ],
    reviewQuestions: [
      {
        id: "cine-exp-1",
        prompt: "If the photo looks a little too bright, the exposure is…",
        options: ["Over the scene", "Perfectly frozen", "Missing a shot list"],
        correctIndex: 0,
        explanation: "Too bright means the camera gathered more light than the scene needed.",
      },
      {
        id: "cine-exp-2",
        prompt: "To isolate a portrait, you usually…",
        options: ["Open the aperture and keep the shutter at 1/60s or faster", "Close to f/22 and use a 2-second shutter", "Ignore brightness"],
        correctIndex: 0,
        explanation: "A wide opening blurs the background. A still shutter keeps the face sharp.",
      },
      {
        id: "cine-exp-3",
        prompt: "The four dots above the challenges show…",
        options: ["Which shots you already nailed", "The ISO number", "The lighting setup"],
        correctIndex: 0,
        explanation: "Each filled dot is one completed exposure challenge.",
      },
    ],
  },
  {
    id: "lighting",
    title: "Light the face",
    missionPrompt: "Read the floorplan, then match the lighting setup from its shadow.",
    takeaways: [
      "The main light shapes the face.",
      "Fill light keeps the dark side readable.",
      "A bigger gap between lights feels more dramatic.",
    ],
    reviewQuestions: [
      {
        id: "cine-lit-1",
        prompt: "A small triangle of light on the shadow cheek is…",
        options: ["Rembrandt lighting", "A wide shot", "A tilted horizon"],
        correctIndex: 0,
        explanation: "Rembrandt lighting leaves that small triangle on the shadow cheek.",
      },
      {
        id: "cine-lit-2",
        prompt: "If the main light is 4× brighter than the fill, the look is…",
        options: ["Dramatic", "Completely flat", "Unlit"],
        correctIndex: 0,
        explanation: "A 4× gap reads as dramatic contrast.",
      },
      {
        id: "cine-lit-3",
        prompt: "Fill light is the…",
        options: ["Softer light that lifts the shadow side", "Only light behind the head", "Camera shutter"],
        correctIndex: 0,
        explanation: "Fill is weaker than the main light and opens the shadow.",
      },
    ],
  },
  {
    id: "shots",
    title: "Cover the scene",
    missionPrompt: "Add a wide shot and a closer shot, then get feedback on the list.",
    takeaways: [
      "A wide shot shows where people are.",
      "A closer shot carries the feeling.",
      "Each cut should add new information.",
    ],
    reviewQuestions: [
      {
        id: "cine-shot-1",
        prompt: "A wide shot is useful because it…",
        options: ["Shows the full figure in the space", "Only shows one eye", "Hides the location"],
        correctIndex: 0,
        explanation: "Wide shots give the audience geography.",
      },
      {
        id: "cine-shot-2",
        prompt: "Over the shoulder means…",
        options: ["We look past one person's shoulder toward the other", "The camera is upside down", "The shot is only a landscape"],
        correctIndex: 0,
        explanation: "Over the shoulder keeps both people in the conversation.",
      },
      {
        id: "cine-shot-3",
        prompt: "Down on a shot-list row…",
        options: ["Moves that shot later in the list", "Deletes the studio", "Changes the ISO"],
        correctIndex: 0,
        explanation: "Up and Down reorder the list. Remove takes a shot out.",
      },
    ],
  },
];

export const WRITING_LESSONS: readonly VisualArtsStudioLesson[] = [
  {
    id: "beats",
    title: "Order the story",
    missionPrompt: "Put the beats in a strong order, then try the Beat Order challenge.",
    takeaways: [
      "The opening shows who wants what.",
      "Most of the trouble belongs in the middle.",
      "Switching frameworks keeps each order saved.",
    ],
    reviewQuestions: [
      {
        id: "write-beat-1",
        prompt: "The middle of a story usually holds…",
        options: ["Most of the complications", "Only the title page", "No change at all"],
        correctIndex: 0,
        explanation: "The middle needs room for pressure to build.",
      },
      {
        id: "write-beat-2",
        prompt: "If you switch from 3-Act to Hero's Journey, your 3-Act order…",
        options: ["Stays saved for when you return", "Is deleted forever", "Becomes a camera setting"],
        correctIndex: 0,
        explanation: "Each framework keeps its own beat order.",
      },
      {
        id: "write-beat-3",
        prompt: "Reset order…",
        options: ["Puts the current framework back in its original sequence", "Deletes every script", "Changes the character name"],
        correctIndex: 0,
        explanation: "Reset order restores the default sequence for the framework you are in.",
      },
    ],
  },
  {
    id: "page",
    title: "Format the page",
    missionPrompt: "Add a scene heading and a line of dialogue, then preview the page.",
    takeaways: [
      "A scene heading tells where and when.",
      "Dialogue sits under the speaker's name.",
      "Preview page shows the formatted script.",
    ],
    reviewQuestions: [
      {
        id: "write-page-1",
        prompt: "A scene heading looks like…",
        options: ["INT. STUDIO - NIGHT", "mara walks in", "(quiet)"],
        correctIndex: 0,
        explanation: "The scene heading names interior or exterior, place, and time.",
      },
      {
        id: "write-page-2",
        prompt: "An actor note is…",
        options: ["A short direction in parentheses", "The whole plot", "A camera ISO"],
        correctIndex: 0,
        explanation: "Actor notes stay tiny, like (quiet).",
      },
      {
        id: "write-page-3",
        prompt: "How much is dialogue tells you…",
        options: ["Whether the page is mostly talk or mostly picture", "The page color", "The lighting ratio"],
        correctIndex: 0,
        explanation: "A healthy scene mixes picture and talk.",
      },
    ],
  },
  {
    id: "arc",
    title: "Change the character",
    missionPrompt: "Fill want, need, flaw, and backstory, then get writing tips.",
    takeaways: [
      "Want is the goal they can say out loud.",
      "Need is the truth they still have to learn.",
      "The ending should not match the start.",
    ],
    reviewQuestions: [
      {
        id: "write-arc-1",
        prompt: "A flaw works best as…",
        options: ["A behavior we can see", "A random adjective with no action", "A camera angle"],
        correctIndex: 0,
        explanation: "Show the flaw in what the character does.",
      },
      {
        id: "write-arc-2",
        prompt: "Backstory here means…",
        options: ["A past event that shaped them", "The page count", "The shot size"],
        correctIndex: 0,
        explanation: "A specific past event beats a vague tragedy.",
      },
      {
        id: "write-arc-3",
        prompt: "Get writing tips asks for…",
        options: ["Notes on the scene and the character", "A public photo upload", "A new subscription"],
        correctIndex: 0,
        explanation: "Tips stay about the writing. Photos are not part of this studio.",
      },
    ],
  },
];

export function lessonsForStudio(studioId: VisualArtsStudioId): readonly VisualArtsStudioLesson[] {
  if (studioId === "cinematography") return CINEMA_LESSONS;
  if (studioId === "screenwriting") return WRITING_LESSONS;
  return PAINTING_LESSONS;
}

export function visualArtsLessonVideo(studioId: string, lessonId: string) {
  const entry = lessonVideoEntry(studioId, lessonId) ?? lessonVideoEntry(studioId);
  return {
    entry,
    videoUrl: resolveNightStudioVideoUrl(entry),
  };
}

export function nextVisualArtsLessonId(lessons: readonly VisualArtsStudioLesson[], currentId: string): string | null {
  const index = lessons.findIndex((lesson) => lesson.id === currentId);
  if (index < 0 || index >= lessons.length - 1) return null;
  return lessons[index + 1].id;
}
