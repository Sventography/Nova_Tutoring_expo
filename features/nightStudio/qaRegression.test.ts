import fs from "node:fs";
import path from "node:path";
import {
  nightStudioDeepLinkGuardKey,
  nightStudioVisibleSurface,
  resolveNightStudioDeepLink,
} from "./flagshipCatalog";
import { highestPaidTier } from "./demoStorage";
import {
  canPersistDemoPause,
  emptyDemoClock,
  pauseDemoClock,
  startDemoClock,
} from "./demoTimer";
import { planByProductId } from "./pricing";

const root = path.resolve(__dirname, "../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

function tierFromPurchases(purchases: Array<{ productId?: string; id?: string }>) {
  return highestPaidTier(...purchases.map((purchase) => planByProductId(String(purchase.productId || purchase.id || ""))?.tier));
}

describe("Night Studio QA regressions", () => {
  const screen = read("app/night-studio.tsx");
  const demoHook = read("features/nightStudio/useNightStudioDemo.ts");
  const discover = read("app/(tabs)/discover.tsx");
  const iap = read("features/nightStudio/nightStudioIap.ts");
  const singing = read("features/nightStudio/studios/music/LearnToSingStudio.tsx");

  it("B1: delayed saved demo time is not overwritten by a mount pause", async () => {
    const saved = {
      started: true,
      startedAt: null,
      elapsedSeconds: 300,
      topicId: "codingScience",
      lessonId: "coding-lab",
      paused: true,
    };
    let disk = JSON.stringify(saved);
    const writes: string[] = [];

    async function delayedRead() {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return disk;
    }
    async function write(next: string) {
      writes.push(next);
      disk = next;
    }

    // Mount happens before AsyncStorage returns. An unstarted in-memory clock
    // must not persist, even if pause is requested.
    const mountClock = emptyDemoClock();
    expect(canPersistDemoPause(mountClock)).toBe(false);
    if (canPersistDemoPause(mountClock)) {
      await write(JSON.stringify(pauseDemoClock(mountClock, Date.now())));
    }

    const loaded = JSON.parse(await delayedRead());
    expect(loaded.elapsedSeconds).toBe(300);
    expect(writes).toEqual([]);
    expect(JSON.parse(disk).elapsedSeconds).toBe(300);

    const paused = pauseDemoClock(startDemoClock(emptyDemoClock(), "music", "piano", 1_000), 4_000);
    expect(canPersistDemoPause(paused)).toBe(false);
    expect(canPersistDemoPause(emptyDemoClock())).toBe(false);

    expect(screen).toContain("if (!demo.ready) return;");
    expect(demoHook).toContain("if (!canPersistDemoPause(current)) return current;");
  });

  it("B2: Coding Basics deep link opens Coding Lab again after backing out", () => {
    let handled: string | null = null;
    const open = (params: { studio: string; topic: string; module: string; ts: string }) => {
      const key = nightStudioDeepLinkGuardKey(params);
      if (!key || handled === key) return null;
      handled = key;
      return resolveNightStudioDeepLink(params);
    };
    const backToHub = () => {
      handled = null;
    };

    const first = open({ studio: "coding-lab", topic: "coding", module: "coding-lab", ts: "100" });
    expect(first?.id).toBe("coding-lab");
    expect(open({ studio: "coding-lab", topic: "coding", module: "coding-lab", ts: "100" })).toBeNull();

    backToHub();
    const second = open({ studio: "coding-lab", topic: "coding", module: "coding-lab", ts: "200" });
    expect(second?.id).toBe("coding-lab");

    expect(discover).toContain("ts: String(Date.now())");
    expect(screen).toContain("params.ts");
    expect(screen).toContain("handledDeepLinkKey");
    expect(screen).toContain("nightStudioDeepLinkGuardKey");
    expect(screen).toMatch(/useMemo\(\s*\(\) => resolveNightStudioDeepLink/);
  });

  it("B3: guest StoreKit Premium and Pro purchases keep the highest paid tier", () => {
    expect(tierFromPurchases([{ productId: "night_studio_premium_annual" }])).toBe("premium");
    expect(tierFromPurchases([{ productId: "night_studio_pro_monthly" }])).toBe("pro");
    expect(tierFromPurchases([
      { productId: "night_studio_standard_annual" },
      { productId: "night_studio_premium_monthly" },
    ])).toBe("premium");
    expect(highestPaidTier("standard", "premium", null)).toBe("premium");
    expect(highestPaidTier("premium", "pro", "standard")).toBe("pro");
    expect(highestPaidTier(null, undefined, "")).toBeNull();

    expect(iap).toContain("readNightStudioPurchaseTier");
    expect(iap).toContain("tierFromStorePurchases");
    expect(iap).toContain("planByProductId");
    expect(demoHook).toContain("readNightStudioPurchaseTier");
    expect(demoHook).toContain("highestPaidTier(remoteTier, storeTier, localTier)");
    expect(demoHook).not.toMatch(/nextTier = remoteTier \|\| localTier \|\| \(paid \? "standard"/);
  });

  it("skips splash for deep links and guards Learn to Sing mic startup", () => {
    expect(screen).toContain('surface === "splash"');
    expect(screen).toContain("nightStudioVisibleSurface");
    expect(screen).toContain("peekResumeWorkspace() || Boolean(deepLink)");
    expect(singing).toContain("mountedRef");
    expect(singing).toContain("listenGen");
    expect(singing).toContain("await session.stop()");
  });

  it("B4: returning to Night Studio after a handled deep link is never blank", () => {
    const params = { studio: "coding-lab", topic: "coding", module: "coding-lab", ts: "100" };
    const deepLinkKey = nightStudioDeepLinkGuardKey(params);
    expect(resolveNightStudioDeepLink(params)?.id).toBe("coding-lab");

    // Mount with Discover Coding Basics params: pending, then Coding Lab. No splash.
    expect(nightStudioVisibleSurface({
      entered: true,
      current: null,
      activeStudio: null,
      deepLinkKey,
      handledDeepLinkKey: null,
    })).toBe("pending");
    expect(nightStudioVisibleSurface({
      entered: true,
      current: null,
      activeStudio: "coding-lab",
      deepLinkKey,
      handledDeepLinkKey: deepLinkKey,
    })).toBe("studio");

    // Back to hub.
    expect(nightStudioVisibleSurface({
      entered: true,
      current: null,
      activeStudio: null,
      deepLinkKey,
      handledDeepLinkKey: deepLinkKey,
    })).toBe("hub");

    // Blur tab, then return with stale route params still present.
    const afterReturn = nightStudioVisibleSurface({
      entered: false,
      current: null,
      activeStudio: null,
      deepLinkKey,
      handledDeepLinkKey: deepLinkKey,
    });
    expect(afterReturn === "splash" || afterReturn === "hub").toBe(true);
    expect(afterReturn).not.toBe("pending");

    // Repeat deep link without ts after Back + blur must also stay non-blank.
    const staleNoTs = nightStudioDeepLinkGuardKey({ studio: "coding-lab", topic: "coding", module: "coding-lab" });
    const repeatWithoutTs = nightStudioVisibleSurface({
      entered: false,
      current: null,
      activeStudio: null,
      deepLinkKey: staleNoTs,
      handledDeepLinkKey: staleNoTs,
    });
    expect(["splash", "hub", "studio"]).toContain(repeatWithoutTs);

    expect(screen).toContain("router.setParams");
    expect(screen).toContain("handledDeepLinkKey");
    expect(screen).toContain('surface === "splash"');
    expect(screen).toContain('surface === "hub"');
  });
});
