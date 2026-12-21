import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  entitlementUnlocksStudio,
  fetchDemoStatus,
  fetchNightStudioEntitlement,
  sendDemoHeartbeat,
} from "./demoApi";
import {
  readAckedDemoSeconds,
  readDemoClock,
  readLocalEntitlement,
  writeAckedDemoSeconds,
  writeDemoClock,
  writeLocalEntitlement,
} from "./demoStorage";
import {
  demoBadgeLabel,
  emptyDemoClock,
  heartbeatDeltas,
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
  const ackedRef = useRef(0);
  clockRef.current = clock;

  const syncHeartbeats = useCallback(async (current: DemoClock) => {
    const deviceKey = await readInstallId();
    const deltas = heartbeatDeltas(current.elapsedSeconds, ackedRef.current);
    let latest = current;
    for (const delta of deltas) {
      const remote = await sendDemoHeartbeat({ elapsedSeconds: delta, deviceKey });
      if (!remote) break;
      const merged = mergeServerDemoStatus(latest, remote, Date.now());
      latest = merged.clock;
      const acked = remote.elapsedSeconds ?? ackedRef.current + delta;
      ackedRef.current = Math.max(ackedRef.current, acked);
      await writeAckedDemoSeconds(owner, ackedRef.current);
      if (merged.subscribed) setSubscribed(true);
    }
    return latest;
  }, [owner]);

  const refresh = useCallback(async () => {
    const stamp = Date.now();
    let next = await readDemoClock(owner, stamp);
    ackedRef.current = await readAckedDemoSeconds(owner);
    const localPaid = await readLocalEntitlement(owner);
    const storePaid = await hasNightStudioPurchase();
    const deviceKey = await readInstallId();
    const remote = await fetchDemoStatus(deviceKey);
    const entitlement = await fetchNightStudioEntitlement(deviceKey);
    const merged = mergeServerDemoStatus(next, remote, stamp);
    next = merged.clock;
    if (remote?.elapsedSeconds !== undefined) {
      ackedRef.current = Math.max(ackedRef.current, remote.elapsedSeconds);
      await writeAckedDemoSeconds(owner, ackedRef.current);
    }
    next = await syncHeartbeats(next);
    const paid = localPaid || storePaid || merged.subscribed || entitlementUnlocksStudio(entitlement);
    if (storePaid || entitlementUnlocksStudio(entitlement)) await writeLocalEntitlement(owner, true);
    await writeDemoClock(owner, next, stamp);
    setClock(next);
    setSubscribed(paid);
    setNow(stamp);
    setReady(true);
  }, [owner, syncHeartbeats]);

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
      void syncHeartbeats(current).then((next) => {
        setClock(next);
        void writeDemoClock(owner, next);
      });
    }, 15000);
    return () => {
      clearInterval(tick);
      clearInterval(beat);
    };
  }, [clock.started, owner, subscribed, syncHeartbeats]);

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
