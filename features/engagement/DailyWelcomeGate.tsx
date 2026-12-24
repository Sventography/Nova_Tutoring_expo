import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";

type QuietContextValue = { paused: boolean; hold(): () => void };
const QuietContext = createContext<QuietContextValue | null>(null);

/** Coordinate optional daily prompts with the learner's current guided flow. */
export function DailyWelcomeGateProvider({ children }: React.PropsWithChildren) {
  const [owners, setOwners] = useState<ReadonlySet<symbol>>(() => new Set());
  const hold = useCallback(() => {
    const token = Symbol();
    setOwners(current => new Set(current).add(token));
    return () => setOwners(current => {
      if (!current.has(token)) return current;
      const next = new Set(current);
      next.delete(token);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ paused: owners.size > 0, hold }), [owners, hold]);
  return <QuietContext.Provider value={value}>{children}</QuietContext.Provider>;
}

export function usePauseDailyWelcome(active: boolean) {
  const hold = useContext(QuietContext)?.hold;
  useLayoutEffect(() => {
    if (active) return hold?.();
  }, [active, hold]);
}

export function useDailyWelcomePaused() {
  return useContext(QuietContext)?.paused ?? false;
}
