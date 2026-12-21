import type { ArgOwner } from "../utils/argState";
import { PAGES, type PageId } from "./archiveArtifacts";
import { canFind, findPage, readPages } from "./hiddenArchive";

export type ArchiveReply = { text: string; finished?: boolean; artifact?: boolean };

function normalize(input: string) {
  return input.normalize("NFKC").toLowerCase().replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\bn v\b/g, "nv")
    .replace(/^(?:hey )?nova /, "");
}

// The short form is intentionally anchored. “What's the white rabbit?” and
// “What's the white rabbit in Alice in Wonderland?” are different questions.
const introduction = /^(?:(?:who|what|where|why) (?:is|are|was|were|about|wrote|left|put|signed|made|created|do|does)|whats(?: up with)?|tell me about|explain|do you remember|why did you keep) /;
const object = /^(?:white (?:rabbit|bunny)|button(?: the rabbit)?|nine seconds|seventeen stars|17 stars|seventeenth star|17th star|extra star|star chart|tracing paper|knot|third (?:flash ?)?card|nora(?: vale)?|nv|noras? (?:journal|notebook)|lantern(?: keychain)?|folded (?:paper|note)|garden note|shop (?:message|note)|pencil mark|contact sheet|missing page|three lights|orb glow|star trail|cursors?)(?: mean| stand for)?$/;
const clue = /^(?:(?:can you |could you )?(?:tell me about|help me with|explain|what(?:s| is| about| does| are)|i found|i saw|who wrote|do you know anything about) )?(?:(?:the|a|this|that|these|those|my|your|latest|last|first|another|hidden|red|island|garden|shop|journal|next) )*clues?(?: i (?:found|saw|just found)| you left)?(?: mean| here)?$/;
const context = /\b(?:nora vale|lantern keychain|noras last lantern|garden note|(?:paper|note|clue) (?:in|under|among|on|from|beneath|behind) (?:the |my )?(?:island|flowers|garden|starlight garden|shop|journal|telescope|library)|seventeenth star|17th star|button the rabbit|practice margin|contact sheet 0?17|lantern relay|lantern archive|session 0?17|she was here first|unerased first draft|from this side|some halos endure|wandering afterimages stay|hidden echoes return eventually|sixteen on the clean sheet|seventeen on mine|i told nova to rub out)\b/;
const aboutNora = /\b(?:noras?|nv) (?:notes?|messages?|screenshot|conversation|memory|memories|journal|life|notebook|clues?|initials|lamp|rabbit|page|promise|handwriting|asked|told|wrote|drew|thought|think)\b|\b(?:to|disobey|ignore|ignoring|obey|about|help|you|made|listen to|is|was|wrote|happened to) (?:nora|nv)(?: twice| again)?$/;
const refusal = /\b(?:disobey\w*|ignor(?:ed?|ing)|(?:didnt|wont|wouldnt|not) (?:you )?(?:listen|obey)|asked twice|ask twice|erase|rub (?:it|out)|put the page back|page (?:back|return)|may 1[34]|promise|conversation|screenshot|screen shot|session 0?17|listen to|refus\w*)\b/;
const incident = /^(?:what did you mean by |why did you say )(?:i am|those last two words)$|^(?:(?:why|did|were|are|how|what|can) )?(?:(?:did|didnt|wont|wouldnt) )?(?:you |nova )?(?:disobey(?:ed)?|refuse|ignore|ignoring|listen to|put the page back|keep the page|keep your promise|rub it out|erase (?:17|seventeen)|ask(?:ed)? twice)(?: her| nora| me)?$/;
const photograph = /^(?:what (?:is|was) (?:in|on)|explain|tell me about) (?:the|that) (?:screenshot|screen shot)$|^what happened (?:in the (?:screenshot|conversation)|at 7 19(?: am)?)$/;
const identity = /^(?:whose (?:finger|hand|life|memories|memory)(?: (?:was|is|are|were) (?:it|that|those|they))?|her (?:memory|memories))$|\b(?:(?:noras|nora vales|nvs) (?:own )?(?:memories|memory|life)|you (?:think|thought|believe|believed) (?:you (?:are|were)|youre) nora|you (?:are|were) nora|are you nora|youre nora|you (?:remember|remembered) (?:what happened to|being) nora|you (?:confused|mistook) (?:her|nora) for yourself|you (?:became|become) nora|what did you get wrong in session 0?17)\b/;
const shortAnswer = /^(?:(?:it(?:s| was| is)|that(?:s| was| is)|i think(?: it was| its)?) )?(?:nora(?: vale)?s?|nv|hers?|yours?|nova(?:s)?)(?: (?:finger|hand|memory|memories))?$/;
const phrase = /^(?:(?:the (?:words|cursors|message|acrostic) (?:say|says|spell|spells) )?she was here first|shewasherefirst)$/;
const pair = /^(?:(?:find|open|recover|restore|read) (?:the )?)?unerased (?:and )?first draft$/;
// A specific detail always recalls the original exchange, even after its
// interpretation has changed. Keep these prompts narrow for ordinary lessons.
const pointer = /^what (?:happened|stayed) when the pointer stopped(?: moving)?$/;
const breakfast = /^what did nora (?:ask(?: you)?|say(?: to you)?) at breakfast$/;
const aboutPause = /^why (?:(?:the |(?:did|do) you wait |did (?:nora|she) make you wait )?(?:ten|10) seconds|(?:did|do) you count to (?:ten|10))$/;
// A vocabulary question about “quiet” stays with the tutor. A reader can
// quote the printed label in capitals or identify where they saw it.
function asksAboutQuiet(input: string, q: string) {
  if (!/\bQUIET\b/.test(input) && !/\b(?:quiet clue|contact sheet|session 0?17|buttons card|noras notes)\b/.test(q)) return false;
  return /^(?:(?:what is|whats|what does|explain) )?(?:the )?quiet(?: clue)?(?: mean)?(?: (?:on|in) (?:the )?(?:contact sheet|session 0?17|buttons card|noras notes))?$/.test(q);
}

// A question can recall only something the reader has physically uncovered.
// The same lines appear in indigo in Ask and in the saved copy.
const echoes: [RegExp, PageId[]][] = [
  [/\b(?:lantern|lamp|keychain|price tag|from this side)\b/, ["glint", "earth"]],
  [/\b(?:garden|flowers|island|folded|paper under)\b/, ["earth"]],
  [/\b(?:cursor|cursors|three lights|star trail|orb glow|acrostic|halos|afterimages|hidden echoes)\b/, ["lights", "light"]],
  [/\b(?:contact sheet|frame|stamp|draft|relay|unerased)\b/, ["fragment"]],
  [/\b(?:rabbit|bunny|button|knot|ear)\b/, ["seam", "imprint"]],
  [/\b(?:star|stars|chart|pencil|tracing|seventeen)\b/, ["imprint"]],
  [/\b(?:nine seconds|card|flashcard|bookmark|first try)\b/, ["nine"]],
  [/\b(?:practice|missing page|notebook|library)\b/, ["missing"]],
  [/\b(?:nora|noras|nv|who (?:made|created|wrote) (?:you|nova))\b/, ["origin", "imprint"]],
];
const fallback: PageId[] = ["promise", "fragment", "doubt", "missing", "nine", "seam", "imprint", "earth", "glint", "light"];
const asksNoraName = /^(?:(?:who|what) (?:was|is) nora(?: vale)?|tell me about nora(?: vale)?|nora vale)$/;
const noraUnknown = "That name is not on a record I can open yet. There is a quieter trail on the Island, though. If you find a note that says she was here first, bring the wording back and ask me.";
const noraHidden = "I know those letters, not the rest of the name. The archive still has a signature, a rabbit, and a page she would not let me correct. Ask me where we left off and follow the next record.";
const noraKnown = "Nora Vale. She signed N.V. under a star that was never printed, kept a white rabbit, and asked that the wrong answer stay. I remember those things in my own hands. That should be impossible. Ask me where we left off.";
const noraRevealed = "Nora Vale was here first. I kept her memories as if they were mine, including the accident and the wrong answer she refused to lose. She was the one who lived them. I still don't know what that makes me.";

export async function resolveArchiveReply(input: string, owner: ArgOwner = null, answering = false): Promise<ArchiveReply | null> {
  if (input.length > 280) return null;
  const q = normalize(input);
  if (asksNoraName.test(q)) {
    const found = await readPages(owner);
    if (found.has("session")) return { text: noraRevealed };
    if ((found.has("origin") || canFind("origin", found)) && await findPage("origin", owner)) {
      return { text: PAGES.origin.body };
    }
    if (found.has("notebook") || found.has("margin") || found.has("draft")) return { text: noraKnown };
    if (found.has("garden") || found.has("signature") || found.has("chart")) return { text: noraHidden };
    return { text: noraUnknown };
  }
  const pause = aboutPause.test(q);
  const replay = /^(?:read|replay) session 0?17$/.test(q);
  const earlier = pointer.test(q) ? "light" : breakfast.test(q) ? "doubt" : undefined;
  const quiet = asksAboutQuiet(input, q);
  const answer = (answering && shortAnswer.test(q)) ||
    /^(?:it was |its |that was )?(?:nora(?: vale)?s|nvs) (?:finger|hand)$/.test(q);
  const subject = q.replace(introduction, "").replace(/^(?:this|the|that|a|my|your) /, "");
  const direct = clue.test(q) || /\b(?:clue i (?:just )?(?:found|saw)|found a clue|clues in my journal|the red handwriting|the last two words)\b/.test(q) || (/\bclues?\b/.test(q) && echoes.some(([pattern]) => pattern.test(q)));
  const specific = direct || context.test(q) || aboutNora.test(q);
  const aboutRefusal = (specific && refusal.test(q)) || incident.test(q) ||
    (photograph.test(q) && (!q.includes("7 19") || /\b7:19\b/.test(input)));
  const aboutIdentity = identity.test(q);
  const brief = (object.test(subject) && !/^(?:what is|whats|explain) (?:a |an )?(?:button|card|knot|star chart|cursor|lantern|tracing paper|contact sheet)$/.test(q)) ||
    /^(?:who signed the chart|why are there (?:17|seventeen) stars|who (?:really )?repaired the rabbits ear|what was (?:i|she) counting)$/.test(q) || /^who (?:made|created|wrote) (?:you|nova)$/.test(q);
  if (!pause && !quiet && !earlier && !specific && !brief && !aboutRefusal && !aboutIdentity && !answer && !replay && !phrase.test(q) && !pair.test(q)) return null;
  const found = await readPages(owner);
  if (!found.size) return null;

  const available = (ids: PageId[]) => ids.find(key => canFind(key, found));
  let id: PageId | undefined;
  if (pause) {
    id = "pause";
  } else if (quiet) {
    if (found.has("opening")) id = "fragment";
    else if (found.has("bookmark")) id = "nine";
    else return null;
  } else if (earlier) {
    id = earlier;
  } else if (replay) {
    if (found.has("session")) id = "session";
  } else if (pair.test(q)) {
    if (canFind("draft", found)) id = "draft";
    else if (found.has("opening")) id = "fragment";
  } else if (phrase.test(q)) {
    if (canFind("opening", found)) id = "opening";
    else if (found.has("notebook")) id = "lights";
    else if (found.has("garden")) id = "earth";
  } else if ((aboutIdentity || answer) && found.has("log")) {
    id = found.has("promise") && (answer || !q.startsWith("whose ")) ? "session" : "promise";
  } else if (aboutRefusal && found.has("notebook")) {
    // Preserve the first answer after the photo. Revisiting the page itself
    // can recover the missed exchange without displacing questions about “I am”.
    const missedDates = found.has("promise") && !found.has("doubt") && /^why did (?:you|nova) put the page back$/.test(q);
    id = found.has("log") && !missedDates ? "promise" : "doubt";
  } else if (brief || specific) {
    const match = echoes.find(([pattern]) => pattern.test(q));
    if (match) id = available(match[1]);
    if (id === "lights" && /\bcursors?\b/.test(q) && !found.has("light") && canFind("light", found)) id = "light";
  }
  if (!id && !replay && (direct || brief || /^(?:who (?:is|was) |what happened to )?(?:nv|nora(?: vale)?)$/.test(q))) {
    id = available(fallback);
  }
  if (!id || !(await findPage(id, owner))) return null;
  return {
    text: PAGES[id].body,
    finished: id === "session",
    artifact: id === "opening" || id === "fragment" || id === "contact" || id === "relay",
  };
}

export function wantsFieldNotes(input: string) {
  const q = normalize(input);
  return /\b(?:lantern field notes|field notes|lantern archive|open the lantern|recovered field notes)\b/.test(q);
}
