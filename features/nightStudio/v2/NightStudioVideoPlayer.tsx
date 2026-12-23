import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { useFocusEffect } from "expo-router";
import { ResizeMode, Video, type AVPlaybackStatus } from "expo-av";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { StudioText } from "../StudioText";
import { NIGHT_STUDIO_THEME as T } from "../theme";
import { nightStudioHaptic } from "./haptics";
import {
  captionAt,
  formatPlaybackClock,
  shouldUseStoryboard,
  type NightStudioCaptionCue,
  type NightStudioStoryboardBeat,
} from "./videoCatalog";

export type NightStudioVideoPlayerProps = {
  videoUrl?: string | null;
  posterLabel?: string;
  title?: string;
  captions?: NightStudioCaptionCue[];
  storyboard?: NightStudioStoryboardBeat[];
  takeaways?: readonly string[];
};

const FALLBACK_BEATS: NightStudioStoryboardBeat[] = [
  { id: "fallback-1", title: "Watch the idea", takeaway: "One clear move is enough to start." },
  { id: "fallback-2", title: "Name the craft", takeaway: "Say what changed in the work." },
  { id: "fallback-3", title: "Take it to practice", takeaway: "Try the same move with your hands." },
];

export function NightStudioVideoPlayer({
  videoUrl = null,
  posterLabel = "Night Studio lesson",
  title = "Watch",
  captions,
  storyboard,
  takeaways,
}: NightStudioVideoPlayerProps) {
  const videoRef = useRef<Video | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(Boolean(captions?.length));
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [failed, setFailed] = useState(false);
  const [trackWidth, setTrackWidth] = useState(1);
  const [beatIndex, setBeatIndex] = useState(0);
  const storyboardMode = shouldUseStoryboard(videoUrl, failed);
  const beats = (storyboard && storyboard.length > 0 ? storyboard : FALLBACK_BEATS).slice(0, 4);
  const activeCaption = captionsOn ? captionAt(captions, positionSec) : null;
  const progress = durationSec > 0 ? Math.min(1, positionSec / durationSec) : 0;

  const unload = useCallback(async () => {
    const node = videoRef.current;
    if (!node) return;
    try { await node.pauseAsync(); } catch { /* already paused */ }
    try { await node.stopAsync(); } catch { /* already stopped */ }
    try { await node.unloadAsync(); } catch { /* already unloaded */ }
  }, []);

  useEffect(() => {
    setFailed(false);
    setPlaying(false);
    setPositionSec(0);
    setDurationSec(0);
  }, [videoUrl]);

  useEffect(() => {
    if (!storyboardMode) return;
    void unload();
  }, [storyboardMode, unload]);

  const pausePlayback = useCallback(() => {
    void videoRef.current?.pauseAsync().catch(() => {});
    setPlaying(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        pausePlayback();
      };
    }, [pausePlayback]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") pausePlayback();
    });
    return () => {
      sub.remove();
      void unload();
    };
  }, [pausePlayback, unload]);

  useEffect(() => {
    if (!storyboardMode) return;
    const timer = setInterval(() => {
      setBeatIndex((current) => (current + 1) % beats.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [beats.length, storyboardMode]);

  const onStatus = useCallback((status: AVPlaybackStatus) => {
    if (!status.isLoaded) {
      if ("error" in status && status.error) setFailed(true);
      return;
    }
    setPlaying(status.isPlaying);
    setMuted(status.isMuted);
    const nextPosition = (status.positionMillis ?? 0) / 1000;
    const nextDuration = (status.durationMillis ?? 0) / 1000;
    setPositionSec((current) => (Math.floor(current) === Math.floor(nextPosition) ? current : nextPosition));
    setDurationSec((current) => (current === nextDuration ? current : nextDuration));
    if (status.didJustFinish) setPlaying(false);
  }, []);

  async function togglePlay() {
    void nightStudioHaptic("impact");
    const node = videoRef.current;
    if (!node) return;
    try {
      if (playing) await node.pauseAsync();
      else await node.playAsync();
    } catch {
      setFailed(true);
    }
  }

  async function toggleMute() {
    void nightStudioHaptic("selection");
    const next = !muted;
    setMuted(next);
    try { await videoRef.current?.setIsMutedAsync(next); } catch { setFailed(true); }
  }

  async function scrub(event: { nativeEvent: { locationX: number } }) {
    if (durationSec <= 0) return;
    const ratio = Math.min(1, Math.max(0, event.nativeEvent.locationX / trackWidth));
    const next = ratio * durationSec;
    setPositionSec(next);
    try { await videoRef.current?.setPositionAsync(next * 1000); } catch { setFailed(true); }
  }

  const header = useMemo(() => (
    <LinearGradient colors={["#1A160C", "#0E0F14", "#070709"]} style={styles.poster}>
      <StudioText style={styles.kicker}>NIGHT STUDIO</StudioText>
      <StudioText accessibilityRole="header" style={styles.posterTitle}>{title}</StudioText>
      <StudioText style={styles.posterLabel}>{posterLabel}</StudioText>
    </LinearGradient>
  ), [posterLabel, title]);

  if (storyboardMode) {
    const beat = beats[beatIndex] ?? beats[0];
    return (
      <View style={styles.shell} testID="night-studio-storyboard">
        {header}
        <View style={styles.storyboard}>
          <StudioText style={styles.storyKicker}>STORYBOARD  ·  {beatIndex + 1} / {beats.length}</StudioText>
          <StudioText style={styles.storyTitle}>{beat.title}</StudioText>
          <StudioText style={styles.storyTakeaway}>{beat.takeaway}</StudioText>
          <View style={styles.pills}>
            {(takeaways ?? beats.map((item) => item.takeaway)).slice(0, 3).map((line, index) => (
              <View key={`${index}-${line}`} style={styles.pill}><StudioText numberOfLines={1} style={styles.pillText}>{line}</StudioText></View>
            ))}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.shell} testID="night-studio-video-player">
      {header}
      <Video
        ref={videoRef}
        source={{ uri: String(videoUrl) }}
        style={styles.video}
        resizeMode={ResizeMode.CONTAIN}
        shouldPlay={false}
        isMuted={muted}
        useNativeControls={false}
        onPlaybackStatusUpdate={onStatus}
        onError={() => setFailed(true)}
      />
      {activeCaption ? (
        <View style={styles.caption}><StudioText style={styles.captionText}>{activeCaption}</StudioText></View>
      ) : null}
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play"} onPress={() => void togglePlay()} style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.78 }]}>
          <Ionicons name={playing ? "pause" : "play"} size={20} color={T.ink} />
        </Pressable>
        <Pressable
          accessibilityRole="adjustable"
          accessibilityLabel="Seek"
          onPress={scrub}
          onLayout={(event: LayoutChangeEvent) => setTrackWidth(Math.max(1, event.nativeEvent.layout.width))}
          style={styles.track}
        >
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
        </Pressable>
        <StudioText style={styles.clock}>{formatPlaybackClock(positionSec)} / {formatPlaybackClock(durationSec)}</StudioText>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? "Unmute" : "Mute"} onPress={() => void toggleMute()} style={styles.ghostBtn}>
          <Ionicons name={muted ? "volume-mute" : "volume-high"} size={18} color={T.champagne} />
        </Pressable>
        {captions?.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={captionsOn ? "Hide captions" : "Show captions"}
            onPress={() => { void nightStudioHaptic("selection"); setCaptionsOn((value) => !value); }}
            style={styles.ghostBtn}
          >
            <StudioText style={styles.cc}>{captionsOn ? "CC" : "CC off"}</StudioText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.surface,
    borderRadius: 20,
    overflow: "hidden",
  },
  poster: { paddingHorizontal: 18, paddingVertical: 16, gap: 4, borderBottomWidth: 1, borderBottomColor: T.hairline },
  kicker: { color: T.gold, fontSize: 11, lineHeight: 16, fontWeight: "800", letterSpacing: 1.6 },
  posterTitle: { color: T.champagne, fontSize: 22, lineHeight: 28, fontWeight: "800" },
  posterLabel: { color: T.muted, fontSize: 14, lineHeight: 20 },
  video: { width: "100%", height: 220, backgroundColor: "#050507" },
  caption: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "rgba(7,7,9,0.86)" },
  captionText: { color: T.champagne, textAlign: "center", fontWeight: "700" },
  controls: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12 },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: T.gold, alignItems: "center", justifyContent: "center",
  },
  ghostBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, height: 10, borderRadius: 999, backgroundColor: T.card, overflow: "hidden", justifyContent: "center" },
  fill: { height: 10, backgroundColor: T.gold },
  clock: { color: T.champagne, fontSize: 12, fontWeight: "700", minWidth: 78 },
  cc: { color: T.gold, fontWeight: "800", fontSize: 12 },
  storyboard: { padding: 18, gap: 10, minHeight: 220, justifyContent: "center" },
  storyKicker: { color: T.gold, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  storyTitle: { color: T.champagne, fontSize: 24, lineHeight: 30, fontWeight: "800" },
  storyTakeaway: { color: T.text, fontSize: 16, lineHeight: 24 },
  pills: { gap: 8, marginTop: 6 },
  pill: {
    borderWidth: 1, borderColor: T.hairline, backgroundColor: T.card, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  pillText: { color: T.champagne, fontWeight: "700", fontSize: 13 },
});
