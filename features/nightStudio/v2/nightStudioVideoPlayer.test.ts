import fs from "node:fs";
import path from "node:path";
import { shouldUseStoryboard } from "./videoCatalog";

const root = path.resolve(__dirname, "../../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("NightStudioVideoPlayer", () => {
  const player = read("features/nightStudio/v2/NightStudioVideoPlayer.tsx");

  it("uses expo-av Video with contain resize and native Black & Gold controls", () => {
    expect(player).toContain('from "expo-av"');
    expect(player).toContain("ResizeMode.CONTAIN");
    expect(player).toContain("<Video");
    expect(player).toContain("playAsync");
    expect(player).toContain("pauseAsync");
    expect(player).toContain("setPositionAsync");
    expect(player).toContain("setIsMutedAsync");
    expect(player).toContain("formatPlaybackClock");
    expect(player).toContain("captionAt");
  });

  it("falls back to an animated storyboard when the remote MP4 is missing or fails", () => {
    expect(shouldUseStoryboard(undefined, false)).toBe(true);
    expect(shouldUseStoryboard("https://cdn.example/lesson.mp4", false)).toBe(false);
    expect(shouldUseStoryboard("https://cdn.example/lesson.mp4", true)).toBe(true);
    expect(player).toContain("shouldUseStoryboard");
    expect(player).toContain('testID="night-studio-storyboard"');
    expect(player).toContain("STORYBOARD");
    expect(player).toContain("onError={() => setFailed(true)}");
    expect(player).not.toMatch(/wall of prose|lorem ipsum/i);
  });

  it("pauses and unloads on unmount or background so audio never leaks", () => {
    expect(player).toContain("unloadAsync");
    expect(player).toContain("stopAsync");
    expect(player).toContain("pauseAsync");
    expect(player).toContain("AppState.addEventListener");
    expect(player).toContain("useFocusEffect");
    expect(player).toMatch(/return \(\) => \{\s*sub\.remove\(\);\s*void unload\(\);/);
  });
});
