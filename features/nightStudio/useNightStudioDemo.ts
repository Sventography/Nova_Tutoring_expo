import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  entitlementUnlocksStudio,
  fetchDemoStatus,
  fetchNightStudioEntitlement,
  sendDemoHeartbeat,
} from "./demoApi";
import {
  highestPaidTier,
  parsePaidTier,
  readAckedDemoSeconds,
  readDemoClock,
  readLocalEntitlement,
  readLocalEntitlementTier,
  writeAckedDemoSeconds,
  writeDemoClock,
  writeLocalEntitlement,
  type NightStudioPaidTier,
} from "./demoStorage";
import {
  demoBadgeLabel,
  emptyDemoClock,
  heartbeatDeltas,
  canPersistDemoPause,
  isDemoClockRunning,
  isDemoExpired,
  mergeServerDemoStatus,
  pauseDemoClock,
  persistElapsed,
  remainingSeconds,
  resumeDemoClock,
  startDemoClock,
  type DemoClock,
} from "./demoTimer";
import type { SubscriptionTier } from "./studios/types";
import { readInstallId } from "./installKey";
import { hasNightStudioPurchase, readNightStudioPurchaseTier } from "./nightStudioIap";
import { readStorefrontCountry } from "./nightStudioIap";

export function useNightStudioDemo(owner: string | null) {
  const [clock, setClock] = useState<DemoClock>(emptyDemoClock());
  const [subscribed, setSubscribed] = useState(false);
  const [paidTier, setPaidTier] = useState<NightStudioPaidTier | null>(null);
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
    const localTier = await readLocalEntitlementTier(owner);
    const storeTier = await readNightStudioPurchaseTier();
    const storePaid = storeTier !== null || await hasNightStudioPurchase();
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
    const remoteTier = parsePaidTier(entitlement?.tier);
    const paid = localPaid || storePaid || merged.subscribed || entitlementUnlocksStudio(entitlement);
    const nextTier = highestPaidTier(remoteTier, storeTier, localTier) || (paid ? "standard" : null);
    if (storePaid || entitlementUnlocksStudio(entitlement) || paid) {
      await writeLocalEntitlement(owner, true, nextTier);
    }
    await writeDemoClock(owner, next, stamp);
    setClock(next);
    setSubscribed(paid);
    setPaidTier(paid ? nextTier : null);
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

  const running = isDemoClockRunning(clock);

  useEffect(() => {
    if (!running || subscribed) return;
    const tick = setInterval(() => {
      const stamp = Date.now();
      setNow(stamp);
      const next = persistElapsed(clockRef.current, stamp);
      clockRef.current = next;
      setClock(next);
      void writeDemoClock(owner, next, stamp);
    }, 1000);
    let live = true;
    const beat = setInterval(() => {
      const stamp = Date.now();
      const current = persistElapsed(clockRef.current, stamp);
      void syncHeartbeats(current).then((next) => {
        if (!live) return;
        setClock(next);
        void writeDemoClock(owner, next);
      });
    }, 15000);
    return () => {
      live = false;
      clearInterval(tick);
      clearInterval(beat);
    };
  }, [running, owner, subscribed, syncHeartbeats]);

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
    const current = clockRef.current;
    const started = current.started
      ? resumeDemoClock({ ...current, topicId: topicId || current.topicId, lessonId: lessonId || current.lessonId }, stamp)
      : startDemoClock(current, topicId, lessonId, stamp);
    const saved = await writeDemoClock(owner, started, stamp);
    clockRef.current = saved;
    setClock(saved);
    setNow(stamp);
    return saved;
  }, [owner]);

  const pauseLesson = useCallback(async () => {
    const current = clockRef.current;
    if (!canPersistDemoPause(current)) return current;
    const stamp = Date.now();
    const paused = pauseDemoClock(current, stamp);
    const saved = await writeDemoClock(owner, paused, stamp);
    clockRef.current = saved;
    setClock(saved);
    setNow(stamp);
    return saved;
  }, [owner]);

  const markSubscribed = useCallback(async (tier?: NightStudioPaidTier | null) => {
    const nextTier = parsePaidTier(tier) || paidTier || "standard";
    await writeLocalEntitlement(owner, true, nextTier);
    setSubscribed(true);
    setPaidTier(nextTier);
  }, [owner, paidTier]);

  const subscriptionTier: SubscriptionTier = subscribed ? (paidTier || "standard") : "demo";

  return {
    ready,
    clock,
    subscribed,
    subscriptionTier,
    storefrontCountry,
    remaining: remainingSeconds(clock, now),
    expired: isDemoExpired(clock, now, subscribed),
    running,
    badge: demoBadgeLabel(clock, now, subscribed),
    startLesson,
    pauseLesson,
    markSubscribed,
    refresh,
  };
}
