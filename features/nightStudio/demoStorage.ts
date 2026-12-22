import AsyncStorage from "@react-native-async-storage/async-storage";
import { withStorageLock } from "../storage/withStorageLock";
import { emptyDemoClock, persistElapsed, type DemoClock } from "./demoTimer";
import { readInstallId } from "./installKey";

export function demoStorageKey(installId: string, owner: string | null): string {
  const who = owner ? "account/" + encodeURIComponent(owner) : "guest";
  return "@nova/night-studio/demo/v1/" + encodeURIComponent(installId) + "/" + who;
}

export function entitlementStorageKey(owner: string | null): string {
  return "@nova/night-studio/entitlement/v1/" + (owner ? "account/" + encodeURIComponent(owner) : "guest");
}

export function ackedDemoStorageKey(installId: string, owner: string | null): string {
  const who = owner ? "account/" + encodeURIComponent(owner) : "guest";
  return "@nova/night-studio/demo-ack/v1/" + encodeURIComponent(installId) + "/" + who;
}

function asClock(value: unknown): DemoClock {
  if (!value || typeof value !== "object" || Array.isArray(value)) return emptyDemoClock();
  const record = value as Partial<DemoClock>;
  return {
    started: record.started === true,
    startedAt: typeof record.startedAt === "number" && Number.isFinite(record.startedAt) ? record.startedAt : null,
    elapsedSeconds: typeof record.elapsedSeconds === "number" && Number.isFinite(record.elapsedSeconds)
      ? Math.max(0, Math.floor(record.elapsedSeconds))
      : 0,
    topicId: typeof record.topicId === "string" ? record.topicId : null,
    lessonId: typeof record.lessonId === "string" ? record.lessonId : null,
    paused: record.paused === true,
  };
}

export async function readDemoClock(owner: string | null, now = Date.now()): Promise<DemoClock> {
  const key = demoStorageKey(await readInstallId(), owner);
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return emptyDemoClock();
  try {
    return persistElapsed(asClock(JSON.parse(raw)), now);
  } catch {
    return emptyDemoClock();
  }
}

export async function writeDemoClock(owner: string | null, clock: DemoClock, now = Date.now()): Promise<DemoClock> {
  const key = demoStorageKey(await readInstallId(), owner);
  return withStorageLock(key, async () => {
    const next = persistElapsed(clock, now);
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}

export async function readAckedDemoSeconds(owner: string | null): Promise<number> {
  const raw = await AsyncStorage.getItem(ackedDemoStorageKey(await readInstallId(), owner));
  const value = Number(raw);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export async function writeAckedDemoSeconds(owner: string | null, seconds: number): Promise<number> {
  const next = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  await AsyncStorage.setItem(ackedDemoStorageKey(await readInstallId(), owner), String(next));
  return next;
}

export type NightStudioPaidTier = "standard" | "premium" | "pro";

export function parsePaidTier(value: unknown): NightStudioPaidTier | null {
  const tier = String(value || "").trim().toLowerCase();
  if (tier === "standard" || tier === "premium" || tier === "pro") return tier;
  return null;
}

const PAID_TIER_RANK: Record<NightStudioPaidTier, number> = {
  standard: 1,
  premium: 2,
  pro: 3,
};

export function highestPaidTier(...values: unknown[]): NightStudioPaidTier | null {
  let best: NightStudioPaidTier | null = null;
  for (const value of values) {
    const tier = parsePaidTier(value);
    if (!tier) continue;
    if (!best || PAID_TIER_RANK[tier] > PAID_TIER_RANK[best]) best = tier;
  }
  return best;
}

export async function readLocalEntitlement(owner: string | null): Promise<boolean> {
  const raw = await AsyncStorage.getItem(entitlementStorageKey(owner));
  return raw === "active" || parsePaidTier(raw) !== null || String(raw || "").startsWith("active:");
}

export async function readLocalEntitlementTier(owner: string | null): Promise<NightStudioPaidTier | null> {
  const raw = await AsyncStorage.getItem(entitlementStorageKey(owner));
  if (!raw) return null;
  if (raw.startsWith("active:")) return parsePaidTier(raw.slice("active:".length));
  return parsePaidTier(raw);
}

export async function writeLocalEntitlement(
  owner: string | null,
  active: boolean,
  tier?: NightStudioPaidTier | null,
): Promise<void> {
  const key = entitlementStorageKey(owner);
  if (!active) {
    await AsyncStorage.removeItem(key);
    return;
  }
  const paid = parsePaidTier(tier);
  await AsyncStorage.setItem(key, paid ? "active:" + paid : "active");
}
