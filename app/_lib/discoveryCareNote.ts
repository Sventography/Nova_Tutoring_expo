export type CareState = {
  note: string;
  acknowledged: boolean;
  shown: boolean;
  signal: string;
  score: number;
};

export type CareResult = {
  careNote: string;
  signal: string;
  score: number;
};

export function initialCareState(): CareState {
  return { note: "", acknowledged: false, shown: false, signal: "", score: 0 };
}

export function draftSaysOkay(entry: string): boolean {
  return /^\s*(?:no[,!\s]+)?i(?:\s*am|'m|m)\s+(?:okay|ok|fine|good|alright)\s*[.!?]*\s*$/i.test(entry);
}

/** Keep a shown care note until the learner acknowledges it or a response brings its own. */
export function applyCareResult(state: CareState, result: CareResult, acknowledged: boolean): CareState {
  const incoming = result.careNote.trim();
  if (incoming) {
    return {
      note: incoming,
      acknowledged: false,
      shown: true,
      signal: result.signal,
      score: result.score,
    };
  }
  if (acknowledged) {
    return { ...state, note: "", acknowledged: true };
  }
  return state;
}
