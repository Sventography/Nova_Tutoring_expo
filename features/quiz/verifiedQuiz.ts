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
const integer = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
export function parseQuizState(raw: unknown): QuizState {
  const r = raw as Partial<Omit<Question, "status"> & Omit<Complete, "status">> & { status?: string };
  if (!r || !uuid(r.attempt_id) || r.total !== 20 ||
      (r.island_quiz_xp !== undefined && !integer(r.island_quiz_xp, 0, 90))) throw Error("Quiz response could not be verified.");
  if (r.status === "complete" && integer(r.correct_count, 0, 20)) return r as Complete;
  if (r.status === "question" && uuid(r.question_id) && integer(r.step, 1, 20) && integer(r.correct_count, 0, 20) &&
      typeof r.topic_id === "string" && typeof r.prompt === "string" && r.prompt.trim() &&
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
      (r.status === "duplicate" && (r.coins_awarded !== 0 || r.debt_paid || r.perfect_debt_paid)) ||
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
    const c: Checkpoint | null = raw ? JSON.parse(raw) : null;
    if (c && (!uuid(c.request) || typeof c.topic !== "string" || (c.attempt && !uuid(c.attempt)))) throw Error("Quiz checkpoint could not be read.");
    return c;
  };
  const exclusive = async <T>(action: () => Promise<T>): Promise<T> => {
    if (locked) throw Error("Quiz request is already saving.");
    locked = true; try { check(); return await action(); } finally { locked = false; }
  };
  const sendAnswer = async (c: Checkpoint): Promise<AnswerReceipt> => {
    const result = parseAnswer(await input.request("answer", c.pending)); check();
    await save({ topic: c.topic, request: c.request, attempt: result.next.attempt_id });
    return result;
  };
  return {
    resume: (topic: string) => exclusive(async (): Promise<{ state: QuizState; receipt?: AnswerReceipt; topic: string }> => {
      let c = await read();
      if (!c) { c = { topic, request: input.newId() }; await save(c); }
      // A lost answer response replays the same persisted choice after reopening.
      if (c.pending) { const receipt = await sendAnswer(c); return { state: receipt.next, receipt, topic: c.topic }; }
      let raw = await input.request(c.attempt ? "current" : "start", c.attempt ?
        { attempt_id: c.attempt } : { topic_id: c.topic, request_id: c.request });
      check();
      const active = raw as { status?: string; attempt_id?: string; topic_id?: string };
      if (active?.status === "active_attempt" && uuid(active.attempt_id)) {
        c = { ...c, attempt: active.attempt_id, topic: active.topic_id || c.topic };
        await save(c);
        raw = await input.request("current", { attempt_id: c.attempt }); check();
      }
      const state = parseQuizState(raw);
      await save({ ...c, attempt: state.attempt_id });
      return { state, topic: c.topic };
    }),
    answer: (question: Question, choice: number) => exclusive(async () => {
      if (!integer(choice, 1, 4)) throw Error("Choose an answer.");
      const c = await read();
      if (!c || c.attempt !== question.attempt_id) throw Error("Quiz changed. Reload the quiz.");
      if (c.pending && (c.pending.question_id !== question.question_id || c.pending.choice !== choice))
        throw Error("Retry the answer already being saved.");
      const pending = { attempt_id: question.attempt_id, question_id: question.question_id, choice };
      await save({ ...c, pending });
      return sendAnswer({ ...c, pending });
    }),
    restart: () => exclusive(async () => { check(); await input.store.removeItem(key); check(); }),
  };
}
