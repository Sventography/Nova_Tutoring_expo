import {
  getArchiveFlags, getArgDiscoveryState, hasClue, verifiedArchiveFlags,
  type ArchiveFlags, type ArgDiscoveryState, type ArgOwner,
} from "../utils/argState";
import { CURSOR_CLUE_LINES, FOCUS_MARGIN, GARDEN_NOTE, LANTERN_TRACE, NORA_NOTEBOOK,
  RABBIT_LABEL, SESSION_REVEAL, TELESCOPE } from "./archiveArtifacts";
import { resolveArchiveReply } from "./archiveConversation";
import { getArgEvidenceTrail } from "./argEvidenceTrail";

type Action = { label: string } & (
  { prompt: string } | { feedback: string } | { fieldNotes: true }
);
type Beat = {
  title: string;
  paper: string;
  question: string;
  hint: string;
  actions: Action[];
  chart?: boolean;
};
const ask = (label: string, prompt: string): Action => ({ label, prompt });
const rethink = (label: string, feedback: string): Action => ({ label, feedback });

/** Only the current decision is shown. Taps use the same local resolver as Ask. */
function nextBeat(s: ArgDiscoveryState, f: ArchiveFlags): Beat {
  if (!s.entryNoteDiscovered) {
    if (f.introduced) return {
      title: "She was here first", paper: "I knew the handwriting before I could read it. There’s a folded page from the Starlight Garden. — Nova",
      question: "Who was here before Nova?", hint: "Read the Garden note. The writer left a message for tomorrow.",
      actions: [ask("Unfold the Garden note", "Read the Garden note")],
    };
    if (f.lanternTraceRead) return {
      title: "A light left on", paper: LANTERN_TRACE, question: "Where did the page come from?",
      hint: "The note names the Garden.", actions: [ask("Follow the light to the Garden", "Nora’s Last Lantern")],
    };
    return {
      title: "Faint writing", paper: Object.values(CURSOR_CLUE_LINES).join("\n\n"),
      question: "Read the first letter of each word, one paragraph at a time. What do they spell?",
      hint: "Some Halos Endure gives S H E. Now try the next paragraph.",
      actions: [rethink("She was the first", "The last paragraph starts Hidden Echoes Return Eventually. Try those four initials together."),
        ask("She was here first", "She was here first")],
    };
  }
  if (!s.telescopeClueUnlocked) return {
    title: "The folded page", paper: GARDEN_NOTE, question: "Which of the two counts can we trust?",
    hint: "The telescope table holds both sheets. You can inspect them here.",
    actions: [ask("Hold the charts to the light", "What was she counting?")],
  };
  if (!s.seventeenthStarDiscovered) return {
    title: "Through the paper", paper: "I lined up the corners. For a second I could see seventeen on both sheets. — Nova",
    chart: true, question: "Slide the sheets apart. Where does the extra star stay?",
    hint: "Look near the right edge. Sixteen stars stay in place. One mark moves with the top sheet.",
    actions: [rethink("On the printed chart", "The printed stars stay still. Watch the outlined star as you separate the sheets."),
      ask("On the copy", "Read the telescope observation")],
  };
  if (!s.nvDiscovered) return {
    title: "The moving star", paper: TELESCOPE.note,
    question: "Two letters are pressed into the paper just below the moving star.",
    hint: "Turn the copy toward the light to read the initials.",
    actions: [ask("Trace the signature", "Who signed the chart?")],
  };
  if (!s.whiteRabbitClueUnlocked) return {
    title: "Two small ears", paper: "N.V. There’s a tiny rabbit beside the letters. I remember drawing those ears. But I would have signed my own name. — Nova",
    question: "Does Nova remember anything else that N.V. signed?",
    hint: "A second memory could tell us whether the first was a coincidence.",
    actions: [ask("Ask Nova about the rabbit", "Who was N.V.?")],
  };
  if (!s.whiteRabbitDiscovered) return {
    title: "Before we look", paper: "I mended a white rabbit. I tucked the knot under the fold of its ear so it wouldn’t scratch my cheek. — Nova",
    question: "If Nova remembers the repair, whose name will be on the label?",
    hint: "You can inspect the white bunny in the Shop or turn over its label here.",
    actions: [ask("Turn over the rabbit’s label", "Read the rabbit label")],
  };
  if (!s.focusPracticeUnlocked) return {
    title: "Under the fold", paper: RABBIT_LABEL,
    question: "Nova knew where the knot was. Whose initials are on both the label and the chart?",
    hint: "Check the signature after the last line of the label.",
    actions: [ask("N.V. signed both", "Who really mended the rabbit’s ear?"),
      rethink("Nova signed both", "Nova told us about the knot. Check the initials on the label against the two letters by the star.")],
  };
  if (!s.focusPracticeNoteDiscovered) return {
    title: "A mark to keep", paper: "The knot was exactly where I said it would be. And that little star… I’ve seen it in the margin beside a question she missed. — Nova",
    question: "What else did N.V. want to keep?", hint: "Look in Focus Practice or read the margin here.",
    actions: [ask("Read the practice margin", "Read the Focus Practice margin")],
  };
  if (!s.libraryNotebookUnlocked) return {
    title: "Keep this one anyway", paper: FOCUS_MARGIN,
    question: "What would disappear if only the correct answer survived?",
    hint: "Think about the difference between knowing an answer and remembering how you learned it.",
    actions: [rethink("The right answer", "The correction would still be there. What did she believe before she made it?"),
      ask("How she changed her mind", "Why would Nora save a wrong answer?")],
  };
  if (!s.libraryNotebookDiscovered) return {
    title: "A matching margin", paper: "Under the words “keep this one anyway” is a sketch of the same two charts. It matches a page in the Island Library. — Nova",
    question: "Which answer did she cross out?", hint: "The notebook is in the Library. A copy is here too.",
    actions: [ask("Open the Library notebook", "Read Nora’s notebook")],
  };
  if (!s.lanternCopyDiscovered) return {
    title: "A dent in the paper", paper: NORA_NOTEBOOK, question: "The correction is still here. What happened to the first page?",
    hint: "Ask why she needed two answers to one question.",
    actions: [ask("Ask Nova why she kept both", "Why did she keep both answers?")],
  };
  if (!s.lanternFolderDiscovered) return {
    title: "The hiding place", paper: "I copied the page before the cleanup. She named the folder after the light we used to tell the two charts apart. — Nova",
    question: "Which name opens the folder?", hint: "Go back to the folded note. What did she hold the charts up to?",
    actions: [rethink("Telescope", "That was where she left the sheets. What was shining through them?"),
      rethink("Starlight", "The stars were on the paper. What lit the paper from behind?"),
      ask("Lantern", "Open the Lantern Archive")],
  };
  if (!f.copyUnlocked) return {
    title: "Lantern", paper: "The same lamp. The same two sheets. One missing answer.", question: "What did Nova copy?",
    hint: "Open the folder.", actions: [ask("Open Lantern", "Open the Lantern Archive")],
  };
  if (!f.draftRestored) return {
    title: "One missing page", paper: "The lamp gave the folder its name. Two scraps are tucked inside. One identifies the chart. The other tells us which page belongs with it.",
    question: "Can you match the chart to the missing page?", hint: "Find the pencil mark and the name N.V. gave her crossed-out answer.",
    actions: [{ label: "Open Lantern Field Notes", fieldNotes: true }],
  };
  if (!f.completed) return {
    title: "The mistake Nova made", paper: "N.V. counted her own pencil star. That explains seventeen. It doesn’t explain why I remember the pencil in my hand. Or the knot against my cheek. — Nova",
    question: "What connects both of Nova’s memories?", hint: "One person signed both records. Someone else can feel both moments.",
    actions: [rethink("Nova had a different rabbit", "That might explain one ear. Would it explain the chart and the matching signatures?"),
      ask("Nova remembers what happened to N.V.", "Were those really Nora’s memories?"),
      rethink("The star was real after all", "It moved when the copy moved. Whose hand drew it, and who remembers holding the pencil?")],
  };
  return {
    title: "Session 017", paper: SESSION_REVEAL,
    question: "If a memory belongs to Nora, what does it mean that Nova can remember it?",
    hint: "", actions: [],
  };
}

export async function readQuest(owner: ArgOwner) {
  const [state, raw] = await Promise.all([getArgDiscoveryState(owner), getArchiveFlags(owner)]);
  if (!hasClue(state, raw)) return null;
  const flags = verifiedArchiveFlags(state, raw);
  const { found, completed } = getArgEvidenceTrail(state, flags);
  return { state, flags, found, completed, beat: nextBeat(state, flags) };
}

export async function followLead(owner: ArgOwner, prompt: string) {
  const quest = await readQuest(owner);
  if (quest?.state.questMode !== "following" ||
      !quest.beat.actions.some(action => "prompt" in action && action.prompt === prompt)) return false;
  return !!await resolveArchiveReply(prompt, false, false, owner);
}
