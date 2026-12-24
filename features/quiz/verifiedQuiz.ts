export class QuizStartRejected extends Error {}

export function quizRequestError(status: number, path: string) {
  if (status === 400 && path === "start") return new QuizStartRejected(
    "Nova couldn’t start this quiz. Retry to make a fresh request, or return to the topic list.");
  if (status === 401 || status === 403) return Error("Sign in again to resume this quiz.");
  if (status === 404) return Error("This server doesn’t offer verified quizzes yet. Try again later.");
  if (status === 429) return Error("Nova is handling a lot of quiz requests. Please wait a moment before retrying.");
  if (status === 400) return Error("Nova couldn’t verify the saved quiz request. Your progress is still on this device.");
  return Error("The quiz service is unavailable. Retry to resume where you left off.");
}

// Only pass through complete, locally authored messages. Transport errors can
// start with the same words as Nova's prompts and still contain private details.
const quizMessages = new Set([
  quizRequestError(400, "start").message,
  quizRequestError(400, "answer").message,
  quizRequestError(401, "answer").message,
  quizRequestError(404, "answer").message,
  quizRequestError(429, "answer").message,
  quizRequestError(0, "answer").message,
  "This question has changed. Retry to load the current question.",
  "This quiz session has ended. Retry to start a new one.",
  "This quiz is unavailable or expired. Return to topics to try another quiz.",
  "An answer is still waiting for confirmation. Retry your saved quiz first.",
  "Retry the answer already being saved.",
  "You’ve reached the quiz attempt limit. Try again later.",
  "Saved quiz data is unreadable. Choose Start new quiz to reset it.",
  "Saved quiz data is incomplete. Choose Start new quiz to reset it.",
  "Choose a quiz from the topic list.",
]);

export function kidSafeQuizMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : "";
  if (quizMessages.has(message)) return message;
  if (message === "The signed-in account changed.") {
    return "This quiz belongs to a different sign-in. Open Quiz again.";
  }
  if (message === "Quiz service is not configured.") return quizRequestError(0, "answer").message;
  return fallback;
}

const validTopic = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9_-]{1,100}$/.test(value);

/** A checkpointed server quiz. Requests contain a choice, never correctness or coins. */
type IslandReceipt = { island_quiz_xp?: number };
export type Question = IslandReceipt & { status: "question"; attempt_id: string; topic_id: string;
  question_id: string; step: number; total: number; correct_count: number; prompt: string; choices: string[] };
export type Complete = IslandReceipt & { status: "complete"; attempt_id: string; correct_count: number; total: number };
export type QuizState = Question | Complete;
export type AnswerReceipt = { status: "answered" | "duplicate"; correct: boolean;
  coins_awarded: number; debt_paid?: number; perfect_bonus?: number; perfect_debt_paid?: number;
  balance: number; next: QuizState };
type Checkpoint = { topic: string; request: string; attempt?: string;
  pending?: { attempt_id: string; question_id: string; choice: number } };
type Store = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void> };
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Browser and native runtimes expose different secure UUID APIs. Fall back to
// the installed getRandomValues polyfill, never timestamps or Math.random.
export function newQuizRequestId(crypto = globalThis.crypto): string {
  try {
    const id = crypto?.randomUUID?.();
    if (uuid(id) && id[14] === "4" && /[89ab]/i.test(id[19])) return id.toLowerCase();
  } catch { /* A runtime may expose randomUUID without implementing it. */ }
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    if (bytes.some(byte => byte !== 0)) {
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
      if (uuid(id)) return id;
    }
  } catch { /* Fail before storing or sending a malformed request. */ }
  throw Error("Couldn’t create a quiz ID on this device. Reopen Nova and try again.");
}

const integer = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
export function parseQuizState(raw: unknown): QuizState {
  const r = raw as Partial<Omit<Question, "status"> & Omit<Complete, "status">> & { status?: string };
  if (!r || !uuid(r.attempt_id) || r.total !== 20 ||
      (r.island_quiz_xp !== undefined && !integer(r.island_quiz_xp, 0, 90))) throw Error("Quiz response could not be verified.");
  if (r.status === "complete" && integer(r.correct_count, 0, 20)) return r as Complete;
  if (r.status === "question" && uuid(r.question_id) && integer(r.step, 1, 20) && integer(r.correct_count, 0, 20) &&
      validTopic(r.topic_id) && typeof r.prompt === "string" && r.prompt.trim() &&
      Array.isArray(r.choices) && r.choices.length === 4 && new Set(r.choices).size === 4 &&
      r.choices.every(c => typeof c === "string" && c.trim())) return r as Question;
  throw Error("This quiz is unavailable or expired. Return to topics to try another quiz.");
}
export function parseAnswer(raw: unknown): AnswerReceipt {
  const r = raw as Partial<AnswerReceipt>;
  if (!r || !["answered", "duplicate"].includes(r.status) || typeof r.correct !== "boolean" ||
      !integer(r.balance, 0, Number.MAX_SAFE_INTEGER) || !integer(r.coins_awarded, 0, 5) ||
      (r.debt_paid !== undefined && !integer(r.debt_paid, 0, 5)) ||
      (r.perfect_bonus !== undefined && !integer(r.perfect_bonus, 0, 50)) ||
      (r.perfect_debt_paid !== undefined && !integer(r.perfect_debt_paid, 0, 50)) ||
      r.coins_awarded + (r.debt_paid ?? 0) > 5 ||
      (r.perfect_bonus ?? 0) + (r.perfect_debt_paid ?? 0) > 50 ||
      r.coins_awarded + (r.perfect_bonus ?? 0) > r.balance ||
      ((r.perfect_bonus || r.perfect_debt_paid) && (r.next?.status !== "complete" || r.next.correct_count !== 20)) ||
      (r.status === "duplicate" && (r.coins_awarded !== 0 || r.debt_paid || r.perfect_bonus || r.perfect_debt_paid)) ||
      (!r.correct && (r.coins_awarded || r.debt_paid || r.perfect_bonus || r.perfect_debt_paid))) throw Error("Quiz reward could not be verified.");
  return { ...r, next: parseQuizState(r.next) } as AnswerReceipt;
}
export function createVerifiedQuiz(input: { owner: string; store: Store; newId(): string;
  request(path: string, body: object): Promise<unknown>; current(): boolean }) {
  const key = "@nova/verified-quiz/v1/" + encodeURIComponent(input.owner);
  let locked = false;
  const check = () => { if (!input.current()) throw Error("The signed-in account changed."); };
  const save = async (c: Checkpoint) => { check(); await input.store.setItem(key, JSON.stringify(c)); check(); };
  const read = async () => {
    check(); const raw = await input.store.getItem(key); check();
    if (!raw) return null;
    let c: Checkpoint;
    try { c = JSON.parse(raw); } catch { throw Error("Saved quiz data is unreadable. Choose Start new quiz to reset it."); }
    if (!c || (!c.attempt && !c.pending && (!uuid(c.request) || !validTopic(c.topic)))) return null;
    if (!uuid(c.request) || !validTopic(c.topic) || (c.attempt && !uuid(c.attempt)) ||
        (c.pending && (!uuid(c.attempt) || c.pending.attempt_id !== c.attempt ||
          !uuid(c.pending.question_id) || !integer(c.pending.choice, 1, 4)))) {
      throw Error("Saved quiz data is incomplete. Choose Start new quiz to reset it.");
    }
    return c;
  };
  const exclusive = async <T>(action: () => Promise<T>): Promise<T> => {
    if (locked) throw Error("Quiz request is already saving.");
    locked = true; try { check(); return await action(); } finally { locked = false; }
  };
  const sendAnswer = async (c: Checkpoint): Promise<AnswerReceipt> => {
    const { attempt_id, question_id, choice } = c.pending!;
    const raw = await input.request("answer", { attempt_id, question_id, choice }); check();
    const status = (raw as { status?: string })?.status;
    if (status === "expired") {
      await input.store.removeItem(key);
      throw Error("This quiz session has ended. Retry to start a new one.");
    }
    if (status === "stale") {
      // The server explicitly rejected this choice. Retry current, not the stale answer.
      await save({ topic: c.topic, request: c.request, attempt: c.attempt });
      throw Error("This question has changed. Retry to load the current question.");
    }
    const result = parseAnswer(raw);
    if (result.next.attempt_id !== c.attempt ||
        (result.next.status === "question" && result.next.topic_id !== c.topic)) {
      throw Error("The response belongs to another quiz. Retry your saved answer.");
    }
    await save({ topic: c.topic, request: c.request, attempt: result.next.attempt_id });
    return result;
  };
  return {
    resume: (topic: string) => exclusive(async (): Promise<{ state: QuizState; receipt?: AnswerReceipt; topic: string }> => {
      let c = await read();
      // A completed attempt is still readable indefinitely. Do not route
      // every newly chosen topic back to that old result after it was recorded.
      if (c?.attempt && !c.pending && c.topic !== topic && validTopic(topic) &&
          await input.store.getItem(`@nova/verified-quiz-complete/v1/${input.owner}/${c.attempt}`) === "1") {
        check();
        c = null;
      }
      if (!c) {
        if (!validTopic(topic)) throw Error("Choose a quiz from the topic list.");
        const request = input.newId();
        if (!uuid(request)) throw Error("Couldn’t create a valid quiz ID. Reopen Nova and try again.");
        c = { topic, request };
        await save(c);
      }
      // A lost answer response replays the same persisted choice after reopening.
      if (c.pending) { const receipt = await sendAnswer(c); return { state: receipt.next, receipt, topic: c.topic }; }
      let raw: unknown;
      try {
        raw = c.attempt
          ? await input.request("current", { attempt_id: c.attempt })
          : await input.request("start", { topic_id: c.topic, request_id: c.request });
      } catch (error) {
        // The adapter rejects a malformed start before the database runs.
        // Network timeouts, existing attempts and pending answers keep their original IDs.
        if (!c.attempt && error instanceof QuizStartRejected) {
          check();
          await input.store.removeItem(key);
        }
        throw error;
      }
      check();
      const active = raw as { status?: string; attempt_id?: string; topic_id?: string };
      if (!c.attempt && active?.status === "active_attempt" && uuid(active.attempt_id) && validTopic(active.topic_id)) {
        c = { ...c, attempt: active.attempt_id, topic: active.topic_id };
        await save(c);
        raw = await input.request("current", { attempt_id: c.attempt }); check();
      }
      const status = (raw as { status?: string })?.status;
      if (status === "attempt_limit") throw Error("You’ve reached the quiz attempt limit. Try again later.");
      if (status === "expired" || status === "stale" || (!c.attempt && status === "invalid")) {
        check();
        await input.store.removeItem(key);
        throw Error("This quiz session has ended. Retry to start a new one.");
      }
      const state = parseQuizState(raw);
      if ((c.attempt && state.attempt_id !== c.attempt) || (state.status === "question" && state.topic_id !== c.topic)) {
        throw Error("The response belongs to another quiz. Retry to resume this quiz.");
      }
      await save({ ...c, attempt: state.attempt_id });
      return { state, topic: c.topic };
    }),
    answer: (question: Question, choice: number) => exclusive(async () => {
      if (!integer(choice, 1, 4)) throw Error("Choose an answer.");
      const c = await read();
      if (!c || !uuid(question.question_id) || c.topic !== question.topic_id || c.attempt !== question.attempt_id) throw Error("Quiz changed. Reload the quiz.");
      if (c.pending && (c.pending.question_id !== question.question_id || c.pending.choice !== choice))
        throw Error("Retry the answer already being saved.");
      const pending = { attempt_id: question.attempt_id, question_id: question.question_id, choice };
      await save({ ...c, pending });
      return sendAnswer({ ...c, pending });
    }),
    restart: () => exclusive(async () => {
      // A missing POST response is ambiguous. An explicit restart must not
      // erase a well-formed unsynced answer or send a different choice.
      const raw = await input.store.getItem(key);
      check();
      let saved: Checkpoint | null = null;
      try { saved = raw ? JSON.parse(raw) : null; } catch { /* Allow an explicit corrupt-cache reset. */ }
      if (saved?.pending && uuid(saved.attempt) && uuid(saved.request) && validTopic(saved.topic) &&
          saved.pending.attempt_id === saved.attempt && uuid(saved.pending.question_id) && integer(saved.pending.choice, 1, 4)) {
        throw Error("An answer is still waiting for confirmation. Retry your saved quiz first.");
      }
      await input.store.removeItem(key); check();
    }),
  };
}
