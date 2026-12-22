import {
  captionAt,
  formatPlaybackClock,
  isRemoteHttpsMp4,
  lessonVideoEntry,
  nightStudioVideoBaseUrl,
  resolveNightStudioVideoUrl,
  shouldUseStoryboard,
} from "./videoCatalog";

describe("Night Studio v2 video catalog", () => {
  it("falls back to storyboard mode when the CDN base URL is unset or not HTTPS", () => {
    expect(nightStudioVideoBaseUrl({})).toBe("");
    expect(nightStudioVideoBaseUrl({ EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL: "" })).toBe("");
    expect(nightStudioVideoBaseUrl({ EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL: "http://cdn.example/videos" })).toBe("");
    const lesson = lessonVideoEntry("coding-lab");
    expect(lesson?.studioId).toBe("coding-lab");
    expect(resolveNightStudioVideoUrl(lesson, {})).toBeNull();
    expect(shouldUseStoryboard(null, false)).toBe(true);
    expect(shouldUseStoryboard(resolveNightStudioVideoUrl(lesson, {}), false)).toBe(true);
  });

  it("builds a remote HTTPS MP4 URL when the CDN base is configured", () => {
    const env = { EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL: "https://cdn.example/night-studio/" };
    expect(nightStudioVideoBaseUrl(env)).toBe("https://cdn.example/night-studio");
    const url = resolveNightStudioVideoUrl(lessonVideoEntry("piano"), env);
    expect(url).toBe("https://cdn.example/night-studio/piano/piano.mp4");
    expect(resolveNightStudioVideoUrl(lessonVideoEntry("painting", "composition"), env)).toBe(
      "https://cdn.example/night-studio/painting/composition.mp4",
    );
    expect(isRemoteHttpsMp4(url)).toBe(true);
    expect(shouldUseStoryboard(url, false)).toBe(false);
    expect(shouldUseStoryboard(url, true)).toBe(true);
  });

  it("reads the CDN base from a static Expo public env key", () => {
    const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "videoCatalog.ts"), "utf8");
    expect(source).toContain("process.env.EXPO_PUBLIC_NIGHT_STUDIO_VIDEO_BASE_URL");
    expect(source).not.toContain("env[NIGHT_STUDIO_VIDEO_BASE_URL_ENV]");
  });

  it("returns the active caption cue and formats playback clocks", () => {
    const lesson = lessonVideoEntry("painting");
    expect(captionAt(lesson?.captions, 0)).toBe(lesson?.storyboard[0].takeaway);
    expect(captionAt(lesson?.captions, 9)).toBe(lesson?.storyboard[1].takeaway);
    expect(captionAt(lesson?.captions, 99)).toBeNull();
    expect(formatPlaybackClock(0)).toBe("0:00");
    expect(formatPlaybackClock(75)).toBe("1:15");
  });
});
