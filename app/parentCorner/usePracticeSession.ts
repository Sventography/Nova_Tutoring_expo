import { useEffect, useRef } from "react";
import { isAccountOwner, type PracticeKind } from "../../features/parentCorner/activity";
import { recordPractice } from "../../features/parentCorner/activityStore";

// Counts time on a learning screen without storing anything written there.
export function usePracticeSession(owner: string | null, kind: PracticeKind, topic: string | null, active: boolean) {
  const started = useRef(0);
  useEffect(() => {
    if (!active || !isAccountOwner(owner)) return undefined;
    started.current = Date.now();
    const account = owner;
    const label = topic;
    return () => {
      const durationSeconds = Math.round((Date.now() - started.current) / 1000);
      if (durationSeconds < 15) return;
      void recordPractice(account, { kind, topic: label, outcome: "completed", durationSeconds });
    };
  }, [owner, kind, topic, active]);
}
