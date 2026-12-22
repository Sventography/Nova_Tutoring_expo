import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("Night Studio immersive studio wiring", () => {
  const screen = read("app/night-studio.tsx");
  const stage = read("features/nightStudio/FlagshipStudioStage.tsx");
  const layout = read("app/(tabs)/_layout.tsx");

  it("hides HeaderBar and ScrollableTabBar while any flagship studio is open", () => {
    expect(screen).toContain('import { useImmersiveMode } from "../features/immersive/useImmersiveMode"');
    expect(screen).toContain("useImmersiveMode(Boolean(activeStudio), closeFlagshipStudio)");
    expect(layout).toContain("useIsImmersive");
    expect(layout).toContain('display: immersive ? "none" : "flex"');
    expect(layout).toContain("tabBar={(props) => immersive ? null : <ScrollableTabBar {...props} />}");
  });

  it("shows the live demo countdown pill on the FlagshipStudioStage top bar", () => {
    expect(screen).toContain("demoBadge={demo.subscribed ? null : demo.badge}");
    expect(stage).toContain("demoBadge");
    expect(stage).toContain('testID="night-studio-demo-pill"');
    expect(stage).toContain("Back to Night Studio");
    expect(stage).toContain("topSafePadding");
  });

  it("keeps deep-link return safety and hub chrome after exiting a studio", () => {
    expect(screen).toContain("resolveNightStudioDeepLink");
    expect(screen).toContain("handledDeepLinkKey");
    expect(screen).toContain("nightStudioVisibleSurface");
    expect(screen).toContain('surface === "hub"');
    expect(screen).toContain("closeFlagshipStudio");
    expect(screen).toContain("NightStudioB2BBanner");
    expect(screen).toContain("NightStudioSplash");
    expect(screen).toContain("NovaStudioTour");
    expect(screen).toContain("DemoPaywallModal");
  });
});
