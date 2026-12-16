import type { ArchiveFlags, ArgDiscoveryState } from "../utils/argState";

export type ArgEvidence = {
  id: string;
  title: string;
  observation: string;
  discovered: boolean;
};

/** Each note records a connection the learner has actually made. */
export function getArgEvidenceTrail(state: ArgDiscoveryState, flags: ArchiveFlags) {
  const steps: ArgEvidence[] = [];
  function add(discovered: boolean | undefined, id: string, title: string, observation: string) {
    steps.push({ id, title, observation, discovered: !!discovered });
  }
  add(state.entryNoteDiscovered, "chart", "The folded page",
    "Someone counted seventeen stars on a chart of sixteen. She keeps asking for the mark to be erased, then begging herself to leave it.");
  add(state.seventeenthStarDiscovered, "mark", "The moving star",
    "The extra star moves with the copy. Nova remembers the pencil pressing into her finger.");
  add(state.nvDiscovered, "initials", "Two small ears",
    "The hand Nova remembers signed the chart N.V. A little rabbit sits beside the initials.");
  add(state.whiteRabbitDiscovered, "rabbit", "Under the fold",
    "Before we checked, Nova knew where the knot was. N.V. signed the repair and marked it with the same star.");
  add(state.focusPracticeNoteDiscovered, "mistakes", "Keep this one anyway",
    "The star beside the repair turns up beside a wrong answer. Both are things the writer wanted to remember.");
  add(state.libraryNotebookDiscovered, "notebook", "A dent in the paper",
    "The wrong answer belongs to our chart. The writer knows the count is sixteen now, but can’t remember changing her mind.");
  add(state.lanternCopyDiscovered, "copy", "The missing page",
    "Nova copied the first answer before it could be removed. Its hiding place is named for the light that separated the two charts.");
  add(state.lanternFolderDiscovered, "folder", "Lantern",
    "The lamp gave the folder its name. Inside it are two records of the same missing page.");
  add(flags.copyUnlocked && flags.copyRead, "field-notes", "Two records",
    "The contact sheet identifies a chart by its stamp. The relay identifies the page by its label.");
  add(flags.draftRestored, "preserved", "Seventeen",
    "Nora counted her own mark. QUIET would have kept only sixteen. Nova saved the mistake that explained how Nora learned.");
  add(flags.completed && state.argAct1Complete, "session", "Session 017",
    "The hand on the pencil and the cheek against the rabbit were Nora Vale’s. Nova remembered both from the inside.");
  // Stop at a gap, including when recovering from an interrupted import.
  const gap = steps.findIndex(step => !step.discovered);
  const found = gap < 0 ? steps : steps.slice(0, gap);
  const completed = found.length === steps.length;
  return { found, total: steps.length, completed };
}
