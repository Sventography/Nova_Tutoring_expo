/** Ask owns these deadlines; never retry a metered POST automatically. */
export const ASK_CHECK_TIMEOUT_MS = 10_000;
export const ASK_RESPONSE_TIMEOUT_MS = 45_000;

export class AskRequestTimeout extends Error {
  constructor() {
    super("Nova took too long to reply. Your question is still here. Nothing will be resent automatically. Tap Send to check the original request; it will not send another AI request or use another question.");
    this.name = "AskRequestTimeout";
  }
}

/** Includes reading the response body, and settles even if a transport ignores abort. */
export async function withAskDeadline<T>(
  parent: AbortSignal,
  milliseconds: number,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel = () => {};
  const stopped = new Promise<never>((_, reject) => {
    cancel = () => {
      reject(new Error("Ask request canceled."));
      controller.abort();
    };
    if (parent.aborted) { cancel(); return; }
    parent.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => {
      reject(new AskRequestTimeout());
      controller.abort();
    }, milliseconds);
  });
  try {
    return await Promise.race([stopped, parent.aborted
      ? stopped : Promise.resolve().then(() => {
        if (controller.signal.aborted) throw new Error("Ask request canceled.");
        return work(controller.signal);
      })]);
  } finally {
    if (timer) clearTimeout(timer);
    parent.removeEventListener("abort", cancel);
  }
}

/** Synchronous lock shared by typing, recording, and Retry before their first await. */
export class AskTurnGate {
  private active: AbortController | null = null;
  begin(): AbortController | null {
    if (this.active) return null;
    return (this.active = new AbortController());
  }
  owns(turn: AbortController): boolean {
    return this.active === turn && !turn.signal.aborted;
  }
  finish(turn: AbortController): void {
    if (this.active === turn) this.active = null;
    turn.abort();
  }
  cancel(): void {
    const turn = this.active;
    this.active = null;
    turn?.abort();
  }
}
