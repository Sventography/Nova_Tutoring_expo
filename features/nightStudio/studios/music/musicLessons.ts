import type { LessonReviewQuestion } from "../../v2/LessonFlowShell";
import { lessonVideoEntry, resolveNightStudioVideoUrl } from "../../v2/videoCatalog";

export type MusicStudioLesson = {
  id: string;
  title: string;
  missionPrompt: string;
  takeaways: readonly [string, string] | readonly [string, string, string];
  reviewQuestions: LessonReviewQuestion[];
};

export const LEARN_TO_SING_LESSONS: readonly MusicStudioLesson[] = [
  {
    id: "live-pitch",
    title: "Match the home pitch",
    missionPrompt: "Start the mic and lock the gold home note inside ±15 cents.",
    takeaways: [
      "Hear the target before you sing.",
      "Aim for the gold center, not the edges.",
      "Hold the tone steady through the last beat.",
    ],
    reviewQuestions: [
      {
        id: "sing-live-1",
        prompt: "Where should the yellow meter sit when you are on pitch?",
        options: ["On the gold center strip", "All the way left", "All the way right"],
        correctIndex: 0,
        explanation: "The gold center is the target. Flat sits left, sharp sits right.",
      },
      {
        id: "sing-live-2",
        prompt: "What does a lock inside ±15 cents mean?",
        options: ["You matched the target closely", "You sang too loudly", "The mic is off"],
        correctIndex: 0,
        explanation: "A lock means the sung pitch landed inside the gold window.",
      },
      {
        id: "sing-live-3",
        prompt: "If the meter sits left of center, the note is…",
        options: ["Flat", "Sharp", "Silent"],
        correctIndex: 0,
        explanation: "Left of center is flat. Right of center is sharp.",
      },
    ],
  },
  {
    id: "warmups",
    title: "Easy warm-ups",
    missionPrompt: "Sing the current warm-up and keep each step in the gold lock.",
    takeaways: [
      "Keep the jaw quiet while the pitch moves.",
      "Use less air if a lip trill stops.",
      "Land each leap, then hold.",
    ],
    reviewQuestions: [
      {
        id: "sing-warm-1",
        prompt: "What should stay loose during a lip trill?",
        options: ["The cheeks and lips", "The shoulders shrugged high", "A locked jaw"],
        correctIndex: 0,
        explanation: "Loose lips keep the trill easy. Extra squeeze stops the buzz.",
      },
      {
        id: "sing-warm-2",
        prompt: "A siren should move…",
        options: ["Without a break in the tone", "With a shout at the top", "Only on one pitch"],
        correctIndex: 0,
        explanation: "The slide stays connected from low to high and back.",
      },
      {
        id: "sing-warm-3",
        prompt: "On an arpeggio leap, you should…",
        options: ["Arrive on the note, then hold", "Scoop past the pitch", "Rush the top note"],
        correctIndex: 0,
        explanation: "Think the chord tone first, land it, then hold.",
      },
    ],
  },
  {
    id: "scales",
    title: "Scale drills",
    missionPrompt: "Sing the selected scale one step at a time and stay in the lock.",
    takeaways: [
      "Hear the next pitch before you sing it.",
      "Step, do not scoop.",
      "Keep the same easy volume on high notes.",
    ],
    reviewQuestions: [
      {
        id: "sing-scale-1",
        prompt: "Do-Re-Mi-Fa-Sol is a…",
        options: ["5-note major scale", "Breath cycle", "Spoken count"],
        correctIndex: 0,
        explanation: "The 5-note major scale climbs Do through Sol.",
      },
      {
        id: "sing-scale-2",
        prompt: "The minor pentascale lowers which step?",
        options: ["The third", "The fifth", "The first"],
        correctIndex: 0,
        explanation: "Natural minor brings the third one half-step closer.",
      },
      {
        id: "sing-scale-3",
        prompt: "On the octave scale, the top note should be…",
        options: ["Easy, not shouted", "As loud as possible", "Skipped"],
        correctIndex: 0,
        explanation: "Keep the same easy volume all the way to the octave.",
      },
      {
        id: "sing-scale-4",
        prompt: "If a step lands sharp, you should…",
        options: ["Soften the jaw and enter from underneath", "Push more air", "Skip the next note"],
        correctIndex: 0,
        explanation: "A quieter jaw helps the pitch settle back to center.",
      },
    ],
  },
  {
    id: "breath",
    title: "Breath pacing",
    missionPrompt: "Follow the gold ring through one full breath cycle.",
    takeaways: [
      "Breathe low into the ribs.",
      "The hold stays quiet.",
      "The exhale is a thin, even stream.",
    ],
    reviewQuestions: [
      {
        id: "sing-breath-1",
        prompt: "4-7-8 means…",
        options: ["Inhale 4, hold 7, exhale 8", "Sing 4 notes only", "Hold one pitch for 4 seconds"],
        correctIndex: 0,
        explanation: "The ring times inhale, hold, then a long even exhale.",
      },
      {
        id: "sing-breath-2",
        prompt: "Where should the breath fill first?",
        options: ["Low into the ribs", "Only the upper chest", "The throat"],
        correctIndex: 0,
        explanation: "Low rib breath keeps the tone steady.",
      },
      {
        id: "sing-breath-3",
        prompt: "A sustained-note breath asks you to…",
        options: ["Hold one pitch for 8 even seconds", "Shout the last second", "Skip the inhale"],
        correctIndex: 0,
        explanation: "Start the tone after the inhale and keep it locked.",
      },
    ],
  },
];

export const GUITAR_LESSONS: readonly MusicStudioLesson[] = [
  {
    id: "neck",
    title: "Plant the shape",
    missionPrompt: "Choose a chord, tap the gold frets, and hear each note.",
    takeaways: [
      "Press just behind the fret.",
      "Mute strings marked X.",
      "Let open strings ring.",
    ],
    reviewQuestions: [
      {
        id: "gtr-neck-1",
        prompt: "Where should a fingertip press?",
        options: ["Just behind the fret", "On top of the metal fret", "Halfway down the neck only"],
        correctIndex: 0,
        explanation: "Just behind the fret gives a clean note with less squeeze.",
      },
      {
        id: "gtr-neck-2",
        prompt: "An X on a chord chart means…",
        options: ["Mute that string", "Play it open", "Barre the whole neck"],
        correctIndex: 0,
        explanation: "X means the string stays silent.",
      },
      {
        id: "gtr-neck-3",
        prompt: "Guitar standard tuning starts on which low string?",
        options: ["E", "G", "C"],
        correctIndex: 0,
        explanation: "Guitar is E-A-D-G-B-E. Ukulele is G-C-E-A.",
      },
    ],
  },
  {
    id: "strum",
    title: "Strum in time",
    missionPrompt: "Start the metronome and keep the strumming hand with the pulse.",
    takeaways: [
      "Down on the beat.",
      "Keep the hand moving on rests.",
      "Slow the tempo until it feels even.",
    ],
    reviewQuestions: [
      {
        id: "gtr-strum-1",
        prompt: "A D stroke is a…",
        options: ["Down-strum", "Muted tap", "Chord name"],
        correctIndex: 0,
        explanation: "D is down, U is up.",
      },
      {
        id: "gtr-strum-2",
        prompt: "If the groove feels rushed, first…",
        options: ["Slow the BPM", "Skip the metronome", "Change every chord faster"],
        correctIndex: 0,
        explanation: "Even time matters more than speed.",
      },
      {
        id: "gtr-strum-3",
        prompt: "Auto-ramp adds 5 BPM every…",
        options: ["4 bars", "1 beat", "60 seconds"],
        correctIndex: 0,
        explanation: "The ramp waits four clean bars before speeding up.",
      },
    ],
  },
  {
    id: "switch",
    title: "Switch chords on the beat",
    missionPrompt: "Tap the gold shape, then land the next chord on the pulse.",
    takeaways: [
      "Verify the shape on the fretboard.",
      "Change on the beat, not after it.",
      "Keep unused strings quiet.",
    ],
    reviewQuestions: [
      {
        id: "gtr-switch-1",
        prompt: "E → A → B7 is…",
        options: ["E major, A major, then B7", "Em, A, then D", "Only ukulele chords"],
        correctIndex: 0,
        explanation: "The drill is E, A, then B7 — not Em, A, D.",
      },
      {
        id: "gtr-switch-2",
        prompt: "A clean switch is counted when…",
        options: ["The tapped frets match the gold shape", "You tap any fret once", "You wait out the timer"],
        correctIndex: 0,
        explanation: "The fretboard check confirms the shape before the next chord.",
      },
      {
        id: "gtr-switch-3",
        prompt: "Land the next chord…",
        options: ["On the beat", "After the beat has passed", "Only when the timer ends"],
        correctIndex: 0,
        explanation: "Timed scoring rewards changes that sit on the pulse.",
      },
    ],
  },
];

export const PIANO_LESSONS: readonly MusicStudioLesson[] = [
  {
    id: "keys",
    title: "Find the home note",
    missionPrompt: "Play C3–C6 and listen for even tone.",
    takeaways: [
      "Start from a landmark key you can see.",
      "Gold keys mark the teaching highlight.",
      "Keep a quiet hand.",
    ],
    reviewQuestions: [
      {
        id: "pno-keys-1",
        prompt: "Middle C is named…",
        options: ["C4", "C3", "A4"],
        correctIndex: 0,
        explanation: "C4 is the usual home landmark on piano.",
      },
      {
        id: "pno-keys-2",
        prompt: "Black keys sit…",
        options: ["In groups of two and three", "Only on the far left", "Under the white keys"],
        correctIndex: 0,
        explanation: "The two-and-three pattern helps you find every C.",
      },
      {
        id: "pno-keys-3",
        prompt: "Octave + moves the keyboard…",
        options: ["Twelve keys higher", "One white key higher", "To bass clef only"],
        correctIndex: 0,
        explanation: "An octave is twelve half-steps.",
      },
    ],
  },
  {
    id: "explore",
    title: "Scales and chords",
    missionPrompt: "Play the highlighted scale or chord, then hear it back.",
    takeaways: [
      "Find the root first.",
      "A chord is a stack of intervals.",
      "Inversions keep the same notes.",
    ],
    reviewQuestions: [
      {
        id: "pno-exp-1",
        prompt: "A major chord stacks…",
        options: ["Root, third, fifth", "Only the root", "Four random keys"],
        correctIndex: 0,
        explanation: "Major is root, major third, and perfect fifth.",
      },
      {
        id: "pno-exp-2",
        prompt: "First inversion puts which note in the bass?",
        options: ["The third", "The root", "The octave only"],
        correctIndex: 0,
        explanation: "The lowest note changes, the chord tones stay.",
      },
      {
        id: "pno-exp-3",
        prompt: "Say the note names so…",
        options: ["Hand and ear stay together", "The metronome stops", "Labels disappear"],
        correctIndex: 0,
        explanation: "Naming the notes keeps reading and playing linked.",
      },
    ],
  },
  {
    id: "sight",
    title: "Read the staff",
    missionPrompt: "Read the gold note, then tap the matching key. The name stays hidden until you answer.",
    takeaways: [
      "Read from the clef.",
      "Name the note before you tap.",
      "Use Hint only after you try.",
    ],
    reviewQuestions: [
      {
        id: "pno-sight-1",
        prompt: "The note name appears…",
        options: ["After you tap a key or Hint", "Always beside the staff", "Only in bass clef"],
        correctIndex: 0,
        explanation: "Sight-reading hides the answer until you guess.",
      },
      {
        id: "pno-sight-2",
        prompt: "Treble G sits on the…",
        options: ["Second line", "Bottom line", "First ledger below"],
        correctIndex: 0,
        explanation: "Treble G is the second line from the bottom.",
      },
      {
        id: "pno-sight-3",
        prompt: "Bass F sits on the…",
        options: ["Fourth line", "Top space", "Middle C ledger"],
        correctIndex: 0,
        explanation: "Bass F is the fourth line, between the two dots of the clef.",
      },
    ],
  },
  {
    id: "ear",
    title: "Hear the interval",
    missionPrompt: "Listen, then name the interval or chord quality.",
    takeaways: [
      "Sing the first pitch, then the second.",
      "The distance is the interval.",
      "Minor sounds darker than major.",
    ],
    reviewQuestions: [
      {
        id: "pno-ear-1",
        prompt: "A perfect fifth is…",
        options: ["7 half-steps", "3 half-steps", "12 half-steps"],
        correctIndex: 0,
        explanation: "P5 spans seven half-steps, like C to G.",
      },
      {
        id: "pno-ear-2",
        prompt: "Minor chords sound darker because…",
        options: ["The third is lowered", "They use only black keys", "The fifth is missing"],
        correctIndex: 0,
        explanation: "The lowered third is the minor color.",
      },
      {
        id: "pno-ear-3",
        prompt: "Replay is for…",
        options: ["Hearing the same question again", "Skipping the answer", "Changing the clef"],
        correctIndex: 0,
        explanation: "Listen as many times as you need before you name it.",
      },
    ],
  },
  {
    id: "rhythm",
    title: "Land the beat",
    missionPrompt: "Start the metronome, then tap with the gold pulse.",
    takeaways: [
      "Wait for the click.",
      "Tap with the beat, not after it.",
      "The pulse keeps going after the first tap.",
    ],
    reviewQuestions: [
      {
        id: "pno-rhy-1",
        prompt: "The metronome is there so you can…",
        options: ["Lock onto a steady beat", "Guess a random tempo", "Hide the staff"],
        correctIndex: 0,
        explanation: "A continuing pulse is the beat you tap against.",
      },
      {
        id: "pno-rhy-2",
        prompt: "If you tap before the click, you are…",
        options: ["Rushing", "Dragging", "Muted"],
        correctIndex: 0,
        explanation: "Early taps rush. Late taps drag.",
      },
      {
        id: "pno-rhy-3",
        prompt: "After the first tap, the beat should…",
        options: ["Keep pulsing", "Stop forever", "Double speed"],
        correctIndex: 0,
        explanation: "The pulse continues so every later tap has a target.",
      },
    ],
  },
];

export function musicLessonVideo(studioId: string, lessonId: string) {
  const entry = lessonVideoEntry(studioId, lessonId) ?? lessonVideoEntry(studioId);
  return {
    entry,
    videoUrl: resolveNightStudioVideoUrl(entry),
  };
}

export function nextLessonId(lessons: readonly MusicStudioLesson[], currentId: string): string | null {
  const index = lessons.findIndex((lesson) => lesson.id === currentId);
  if (index < 0 || index >= lessons.length - 1) return null;
  return lessons[index + 1].id;
}
