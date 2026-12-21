import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { fetchDemoStatus, sendDemoHeartbeat } from "./demoApi";
import { readDemoClock, readLocalEntitlement, writeDemoClock, writeLocalEntitlement } from "./demoStorage";
import {
  demoBadgeLabel,
  emptyDemoClock,
  isDemoExpired,
  mergeServerDemoStatus,
  persistElapsed,
  remainingSeconds,
  startDemoClock,
  type DemoClock,
} from "./demoTimer";
import { readInstallId } from "./installKey";
import { hasNightStudioPurchase } from "./nightStudioIap";
import { readStorefrontCountry } from "./nightStudioIap";

export function useNightStudioDemo(owner: string | null) {
  const [clock, setClock] = useState<DemoClock>(emptyDemoClock());
  const [subscribed, setSubscribed] = useState(false);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [storefrontCountry, setStorefrontCountry] = useState<string | null>(null);
  const clockRef = useRef(clock);
  clockRef.current = clock;

  const refresh = useCallback(async () => {
    const stamp = Date.now();
    let next = await readDemoClock(owner, stamp);
    const localPaid = await readLocalEntitlement(owner);
    const storePaid = await hasNightStudioPurchase();
    const remote = await fetchDemoStatus();
    const merged = mergeServerDemoStatus(next, remote, stamp);
    next = merged.clock;
    const paid = localPaid || storePaid || merged.subscribed;
    if (storePaid) await writeLocalEntitlement(owner, true);
    await writeDemoClock(owner, next, stamp);
    setClock(next);
    setSubscribed(paid);
    setNow(stamp);
    setReady(true);
  }, [owner]);

  useEffect(() => {
    let live = true;
    setReady(false);
    void refresh().catch(() => { if (live) setReady(true); });
    void readStorefrontCountry().then((country) => { if (live) setStorefrontCountry(country); });
    return () => { live = false; };
  }, [refresh]);

  useEffect(() => {
    if (!clock.started || subscribed) return;
    const tick = setInterval(() => {
      const stamp = Date.now();
      setNow(stamp);
      const next = persistElapsed(clockRef.current, stamp);
      clockRef.current = next;
      setClock(next);
      void writeDemoClock(owner, next, stamp);
    }, 1000);
    const beat = setInterval(() => {
      const stamp = Date.now();
      const current = persistElapsed(clockRef.current, stamp);
      void readInstallId().then((installId) =>
        sendDemoHeartbeat({
          elapsedSeconds: current.elapsedSeconds,
          started: current.started,
          installId,
        }).then((remote) => {
          if (!remote) return;
          const merged = mergeServerDemoStatus(current, remote, Date.now());
          setClock(merged.clock);
          if (merged.subscribed) setSubscribed(true);
          void writeDemoClock(owner, merged.clock);
        }),
      );
    }, 15000);
    return () => {
      clearInterval(tick);
      clearInterval(beat);
    };
  }, [clock.started, owner, subscribed]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        void writeDemoClock(owner, persistElapsed(clockRef.current, Date.now()));
        return;
      }
      void refresh();
    });
    return () => sub.remove();
  }, [owner, refresh]);

  const startLesson = useCallback(async (topicId: string, lessonId: string) => {
    const stamp = Date.now();
    const next = startDemoClock(clockRef.current, topicId, lessonId, stamp);
    const saved = await writeDemoClock(owner, next, stamp);
    setClock(saved);
    setNow(stamp);
    return saved;
  }, [owner]);

  const markSubscribed = useCallback(async () => {
    await writeLocalEntitlement(owner, true);
    setSubscribed(true);
  }, [owner]);

  return {
    ready,
    clock,
    subscribed,
    storefrontCountry,
    remaining: remainingSeconds(clock, now),
    expired: isDemoExpired(clock, now, subscribed),
    badge: demoBadgeLabel(clock, now, subscribed),
    startLesson,
    markSubscribed,
    refresh,
  };
}
