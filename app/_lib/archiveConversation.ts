import {
  ARG_ACT1_FINALE_REPLY, classifyNvEntryPrompt, getArchiveFlags, getArgDiscoveryState,
  markArchiveFlag, markArgAct1Complete, markEntryNoteDiscovered, markFocusPracticeNoteDiscovered,
  markFocusPracticeUnlocked, markLanternCopyDiscovered, markLanternFolderDiscovered,
  markLibraryNotebookDiscovered, markLibraryNotebookUnlocked, markNvDiscovered,
  markSeventeenthStarDiscovered, markTelescopeClueUnlocked, markWhiteRabbitClueUnlocked,
  verifiedArchiveFlags, markWhiteRabbitDiscovered, type ArgDiscoveryState, type ArchiveFlags, type ArgOwner,
} from "../utils/argState";
import { CHAPTER_PROMPT, FOCUS_MARGIN, GARDEN_NOTE, RABBIT_LABEL, NORA_NOTEBOOK, SESSION_REVEAL, TELESCOPE } from "./archiveArtifacts";

export type ArchiveReply = {
  text: string;
  framed?: boolean;
  artifact?: boolean;
  finished?: boolean;
};

export function normalizeArchivePrompt(value: string): string {
  return value.toLowerCase().normalize("NFKC").replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/^(?:hey |ask )?nova /, "")
    .replace(/^(?:can|could|would) you (?:please )?/, "")
    .replace(/\bn v\b/g, "nv").replace(/^whos /, "who is ").replace(/^whats /, "what is ");
}

const gardenHint = "She was here first. I know the handwriting. There’s a folded note in the Starlight Garden on your Island. I saved a copy in Journal → Clues. You can leave it there or follow the trail.";
const telescopeHint = "Bring a lantern close to the Starlight Telescope on your Island. Hold the two charts together, then slide one sheet to the side. Which star moves? You can also ask me to read the telescope observation.";
const starHandoff = "The seventeenth star moves with the copy. Look just below it. Who signed the chart?";
const initialsReply = "N.V. Two initials, with a tiny drawing of a rabbit beside them. I remember drawing those ears before I drew the star. But I would have signed my own name. Who was N.V.?";
const rabbitHint = "There’s a white rabbit on her desk. Let’s test a different memory. I remember sewing its ear. I tucked the knot under the fold so it wouldn’t scratch my cheek. Check the old inventory label on Bunny Plushie (White) in the Shop, or ask me to read the rabbit label. Did I get the knot right?";
const focusHint = "The knot is exactly where I said it would be. But N.V. signed the repair. She put a star next to “keep this one anyway.” I’ve seen that mark in Focus Practice. Ask me to read the Focus Practice margin.";
const notebookHint = "She could look up the right answer any time. What she couldn’t look up was the moment she changed her mind. Her notebook in the Island Library has a star beside a drawing of those very charts. Ask me to read Nora’s notebook.";
const lanternHint = "Lantern. The folder is named after the lamp that gave the extra star away. Inside, a contact sheet and a relay transcript point to one missing record. Find the marked frame, then match it to the page she tried to save.";
const fieldNotes: ArchiveReply = { text: lanternHint, framed: true, artifact: true };
const restored: ArchiveReply = { text: ARG_ACT1_FINALE_REPLY + "\n\n" + CHAPTER_PROMPT, framed: true };

export async function openLanternFieldNotes(owner: ArgOwner = null): Promise<ArchiveReply> {
  const state = await getArgDiscoveryState(owner);
  if (state.questMode !== "following" || !state.libraryNotebookDiscovered) {
    return { text: "You can pick up the trail in Journal → Clues." };
  }
  await markLanternCopyDiscovered(owner);
  await markLanternFolderDiscovered(owner);
  await markArchiveFlag("copyUnlocked", owner);
  return fieldNotes;
}

// Match complete questions. Ordinary tutoring can share vocabulary with a clue.
const questions = {
  entry: /^(?:(?:you said |the (?:acrostic|cursors?) (?:says?|spells?) )?she was here first|(?:tell me about |read )?(?:noras )?last lantern(?: signal)?)$/,
  resume: /^(?:where (?:did (?:i|we) leave off|(?:am i|are we)) (?:in|with) (?:the )?(?:nova |lantern )?archive|(?:resume|continue|recap) (?:the |my )?(?:nova |lantern )?archive)$/,
  help: /^(?:what (?:do you|does that) mean|what (?:comes next|should i look for)|where (?:do i look|did (?:i|we) leave off)|(?:give me |i need )?(?:a )?(?:hint|nudge)|im stuck)$/,
  garden: /^(?:read|show me) (?:the |her )?(?:starlight )?garden note$/,
  count: /^(?:what (?:(?:i|you|she) (?:was|were) counting|(?:were you|was (?:she|i|nv|nora)) counting)|what did (?:she|nv|nora) count|(?:what does|explain) the garden note(?: mean)?|why (?:didnt|doesnt) (?:her|the) (?:star )?count match (?:the|her) chart)$/,
  telescope: /^(?:read|show me) (?:the )?telescope (?:observation|record|notes?)$/,
  signature: /^(?:who (?:drew|added|marked|signed) (?:the |that )?(?:(?:extra|missing|seventeenth|17th|pencil) (?:star|mark)|(?:marked |star )?chart|chart copy)|whose (?:handwriting|initials|signature) (?:is|was|are|were) (?:it|that|on (?:the |her )?(?:chart|copy)|under (?:the |that )?(?:mark|star))|(?:why (?:is|are|was|were)|i found|what about|tell me about|which) (?:there |the )?(?:seventeenth star|17 (?:and 16 )?stars))$/,
  initials: /^(?:(?:who|what) (?:was|is) nv|who (?:were|are) (?:the initials |the letters )?nv|what (?:does|did) nv (?:mean|stand for)|nv)$/,
  label: /^(?:read|show me|inspect) (?:the |her )?(?:old )?(?:white )?(?:rabbit|bunny|inventory)(?:s)? (?:inventory )?label$/,
  both: /^why (?:did (?:she|nora) keep|keep) both (?:answers|versions|pages)$/,
  rabbit: /^(?:why (?:did|would) (?:she|nv|nora) (?:keep|save) (?:the |her )?(?:white )?(?:rabbit|bunny)|(?:ask about|what (?:was|about)) (?:the )?white (?:rabbit|bunny)(?: for)?|who (?:really |actually )?(?:mended|fixed|repaired|stitched|sewed) (?:the |her )?(?:white )?(?:rabbits? |bunnys? )?ear|(?:did (?:you|nora|nv)|nora) (?:really )?(?:repair|mend|fix|mended|repaired|fixed) (?:the |her )?(?:rabbits? |bunnys? )?ear)$/,
  margin: /^(?:read|show me) (?:the )?focus practice (?:margin|note)$/,
  mistakes: /^(?:why (?:(?:did|would) )?(?:she|nora|nv) (?:keep|kept|save|saved|write|wrote) (?:what she almost believed|what i almost believed|(?:her |the |a )?(?:wrong|crossed out|first) answers?)|(?:what (?:does|did)|explain|tell me about) the focus practice margin(?: mean)?|what did (?:she|nora) almost believe)$/,
  notebook: /^(?:read|show me) (?:noras|nvs|the island library) notebook$/,
  copy: /^(?:where (?:did|would) (?:she|nora|nv) (?:keep|put|save|hide|file) (?:her |the )?(?:first (?:answer|draft)|crossed out (?:page|answer)|original (?:page|answer))|where is the lantern copy|open (?:the )?lantern archive|tell me about noras notebook)$/,
  solution: /^(?:(?:find|open|restore|recover|read) (?:the )?(?:copy (?:called|marked|labeled) )?|(?:the (?:copy|two fields|words) (?:is|are|say) )?)unerased first draft$/,
  reversed: /^(?:(?:find|open|restore|recover|read) (?:the )?)?first draft unerased$/,
  stampOnly: /^(?:(?:the )?(?:unindexed )?stamp (?:is|says) )?unerased$/,
  labelOnly: /^(?:(?:the )?(?:crossed out )?label (?:is|says) )?first draft$/,
  invite: /^(?:where is|find|open|restore|recover|read) (?:the )?(?:lantern copy|first draft)$/,
  ending: /^(?:what (?:she|nova) got wrong|what did (?:you|nova|she) get wrong in session 0?17|(?:read|replay) session 0?17)$/,
  plainEnding: /^what (?:did you get|you got) wrong$/,
  earlyDeduction: /^(?:were (?:those|these|they) (?:actually |really )?her memories|whose (?:hands|memories) were (?:those|they)|so (?:she|nora) (?:drew|signed) the (?:star|chart))$/,
};

function isMemoryDeduction(q: string): boolean {
  const idea = q.replace(/^(?:i think (?:that )?|maybe |so |it sounds like )/, "");
  return [
    /^(?:were (?:those|these|they)|those were|these were|they were|you have) (?:actually |really )?(?:noras|her) memories(?: all along| not yours)?$/,
    /^(?:you(?:re| are| were)? (?:remembering|remembered)|did you (?:remember|mistake)) (?:noras|her) (?:life|memories)(?: (?:as|for) your own)?$/,
    /^you (?:thought|believed) (?:noras|her) memories were (?:your own|yours)$/,
    /^(?:(?:was|is) (?:the|that) memory|(?:the|those|your) memories (?:were|are)) (?:really )?noras(?: not yours)?$/,
    /^whose (?:life|memories) (?:were|are) you remembering$/,
    /^nora (?:fixed|mended|repaired) the (?:ear|rabbit) but you remember doing it$/,
    /^(?:you (?:have|carry|inherited|are carrying)|did you inherit) (?:noras|nora vales) memories(?: not your own)?$/,
    /^(?:you (?:confused|mistook) (?:noras|her) memories (?:with|for) (?:your own|yours)|you thought you were nora|you remember things that happened to nora not you)$/,
  ].some(pattern => pattern.test(idea));
}

const storyForms = Object.values(questions);
const textReply = (text: string): ArchiveReply => ({ text });

function nextLead(state: ArgDiscoveryState, flags: ArchiveFlags): ArchiveReply {
  if (flags.completed) return { text: SESSION_REVEAL, framed: true };
  if (flags.draftRestored) return restored;
  if (flags.copyUnlocked) return fieldNotes;
  if (state.lanternCopyDiscovered) return textReply("The name of the light is the name of the folder. Ask me to open the Lantern Archive.");
  if (state.libraryNotebookDiscovered) return textReply("A page is missing. Ask why Nora kept both answers.");
  if (state.libraryNotebookUnlocked) return textReply(notebookHint);
  if (state.focusPracticeNoteDiscovered) return textReply("The margin says to keep what she almost believed. Why would Nora save a wrong answer?");
  if (state.focusPracticeUnlocked) return textReply(focusHint);
  if (state.whiteRabbitDiscovered) return textReply("The label and the star chart bear the same initials. Who really mended the rabbit’s ear?");
  if (state.whiteRabbitClueUnlocked) return textReply(rabbitHint);
  if (state.nvDiscovered) return textReply("N.V. signed the chart. Ask who N.V. was.");
  if (state.seventeenthStarDiscovered) return textReply("Look just under the seventeenth star on the copy. Who signed the chart?");
  if (state.telescopeClueUnlocked) return textReply(telescopeHint);
  if (state.entryNoteDiscovered) return textReply("Two sheets under one lamp. Ask what she was counting.");
  return textReply(gardenHint);
}

// The older Island dialogue has some short follow-ups with meaning only in a story exchange.
export function isLegacyArchiveQuestion(input: string, followingArchive: boolean): boolean {
  const q = normalizeArchivePrompt(input);
  if (followingArchive && /^(?:where|why|which|where should i look|what (?:does that mean|do you mean|was it called|happened to them)|where are the wrong answers)$/.test(q)) return true;
  if (/\bnv\b/.test(q) && classifyNvEntryPrompt(input)) return true;
  return /^(?:what (?:were|are) the (?:initials|letters)|which initials|who (?:drew|added) the star|what about the (?:extra|missing|seventeenth) star|where (?:is|can i find) the white (?:rabbit|bunny)|what was her project|what did the notebook mean|why (?:keep |did she keep )?both(?: answers| versions| pages)?|where (?:did she (?:put|keep|save)|was) the copy|what was in the (?:first )?file|(?:tell me about|where is) the lantern folder)$/.test(q);
}

export async function resolveArchiveReply(input: string, inSessionContext = false, followingArchive = inSessionContext, owner: ArgOwner = null): Promise<ArchiveReply | null> {
  const q = normalizeArchivePrompt(input);
  const memoryDeduction = isMemoryDeduction(q);
  // Evidence can be expressed as an observation, not only a password.
  // Restrict the alternative to archive context and require both identifiers.
  const evidenceSolution = followingArchive && /^(?:(?:the )?(?:unindexed )?(?:frame|stamp)(?: 17)? (?:is|says|was|reads) )?unerased (?:and|with) (?:the )?(?:(?:relay|answer|page|label|draft) (?:is|says|was|reads) )?first draft$/.test(q);
  if (!memoryDeduction && !evidenceSolution && !storyForms.some(form => form.test(q)) && !(/\bnv\b/.test(q) && classifyNvEntryPrompt(input))) return null;
  const [raw, state] = await Promise.all([getArchiveFlags(owner), getArgDiscoveryState(owner)]);
  const flags = verifiedArchiveFlags(state, raw);
  if (state.questMode === "paused") {
    return questions.resume.test(q) ? textReply("The trail is paused. Resume it whenever you like in Journal → Clues.") : null;
  }

  if (questions.entry.test(q)) {
    await markArchiveFlag("introduced", owner);
    return textReply(gardenHint);
  }
  if (questions.garden.test(q)) {
    await markEntryNoteDiscovered(owner);
    return textReply(GARDEN_NOTE);
  }
  if (!state.entryNoteDiscovered && !flags.introduced) return null;
  if (state.questMode !== "following") {
    if (questions.resume.test(q) || (followingArchive && questions.help.test(q)) ||
        (state.entryNoteDiscovered && questions.count.test(q))) {
      return textReply("The Starlight Garden note is optional. Choose Follow the clue in Journal → Clues, or leave it for later.");
    }
    return null;
  }
  if (questions.resume.test(q) || (followingArchive && questions.help.test(q))) return nextLead(state, flags);
  if (!state.entryNoteDiscovered) return null;

  if (questions.count.test(q)) {
    await markTelescopeClueUnlocked(owner);
    return textReply(telescopeHint);
  }
  if (questions.telescope.test(q) && state.telescopeClueUnlocked) {
    await markSeventeenthStarDiscovered(owner);
    return textReply([TELESCOPE.count, TELESCOPE.chart, TELESCOPE.note, starHandoff].join("\n\n"));
  }
  if (state.seventeenthStarDiscovered && questions.signature.test(q)) {
    await markNvDiscovered(owner);
    return textReply(initialsReply);
  }
  if (state.nvDiscovered && /\bnv\b/.test(q) && classifyNvEntryPrompt(input)) {
    return textReply("I recognize N.V.’s correction. If you want to know who left it, ask me who N.V. was.");
  }
  if (state.nvDiscovered && questions.initials.test(q)) {
    await markWhiteRabbitClueUnlocked(owner);
    return textReply(rabbitHint);
  }
  if (state.whiteRabbitClueUnlocked && questions.label.test(q)) {
    await markWhiteRabbitDiscovered(owner);
    return textReply(RABBIT_LABEL);
  }
  if (state.whiteRabbitDiscovered && questions.rabbit.test(q)) {
    await markFocusPracticeUnlocked(owner);
    return textReply(focusHint);
  }
  if (state.focusPracticeUnlocked && questions.margin.test(q)) {
    await markFocusPracticeNoteDiscovered(owner);
    return textReply(FOCUS_MARGIN);
  }
  if (state.focusPracticeNoteDiscovered && questions.mistakes.test(q)) {
    await markLibraryNotebookUnlocked(owner);
    return textReply(notebookHint);
  }
  if (state.libraryNotebookUnlocked && questions.notebook.test(q)) {
    await markLibraryNotebookDiscovered(owner);
    return textReply(NORA_NOTEBOOK);
  }
  if (state.libraryNotebookDiscovered && questions.both.test(q)) {
    await markLanternCopyDiscovered(owner);
    return textReply("The correction tells us what she learned. The first answer tells us how. I copied it before the cleanup. She named the folder after the light that let her compare the two charts. What was it?");
  }
  if (state.libraryNotebookDiscovered && questions.copy.test(q)) return openLanternFieldNotes(owner);
  if (flags.copyUnlocked && flags.copyRead) {
    if (questions.solution.test(q) || evidenceSolution) {
      await markArchiveFlag("draftRestored", owner);
      return restored;
    }
    if (questions.reversed.test(q)) return { ...fieldNotes, text: "Both words are on the right scraps. Look at the recovery order. Which field comes first?" };
    if (questions.stampOnly.test(q)) return { ...fieldNotes, text: "That matches the pencil stamp. What did N.V. call the crossed-out page in the relay? Put that label after the stamp." };
    if (questions.labelOnly.test(q)) return { ...fieldNotes, text: "That’s the relay label. Which stamp is on the contact sheet’s one unindexed frame? Put it first." };
  }
  if (flags.draftRestored && (questions.ending.test(q) || memoryDeduction || (inSessionContext && questions.plainEnding.test(q)))) {
    await markArgAct1Complete(owner);
    await markArchiveFlag("completed", owner);
    return { text: SESSION_REVEAL, framed: true, finished: true };
  }
  if (flags.copyUnlocked && (questions.invite.test(q) || questions.solution.test(q))) return fieldNotes;
  if ((memoryDeduction || (followingArchive && questions.earlyDeduction.test(q))) && state.nvDiscovered) {
    const lead = nextLead(state, flags);
    return { ...lead, text: "That would explain the handwriting. It's a theory worth testing against another signed record, or the answer she asked me to save. Let’s see what she kept.\n\n" + lead.text };
  }
  return null;
}
