import React, { useCallback, useRef, useState } from "react";
import { AppState, View, Pressable, Text } from "react-native";
import { useFocusEffect } from "expo-router";
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";

type Track = { id: string; title: string; source: any };

const TRACKS: Track[] = [
  { id: "calm",      title: "Calm",      source: require("../assets/sounds/calm.mp3") },
  { id: "ocean",     title: "Ocean",     source: require("../assets/sounds/ocean.mp3") },
  { id: "fireplace", title: "Fireplace", source: require("../assets/sounds/fireplace.mp3") },
  { id: "rain",      title: "Rain",      source: require("../assets/sounds/rain.mp3") },
];

type Selection = { track: string; sound: Audio.Sound | null };

export default function SoundBar() {
  const selection = useRef<Selection | null>(null);
  const focused = useRef(false);
  const releasing = useRef<Promise<unknown> | undefined>(undefined);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState("");

  const releaseSelection = useCallback(() => {
    const previous = selection.current;
    selection.current = null;
    const sound = previous?.sound;
    if (sound) releasing.current = sound.unloadAsync().catch(() => sound.setStatusAsync({ shouldPlay: false }).catch(() => {}));
    return releasing.current;
  }, []);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    setCurrent(null);
    setError("");
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background" || state === "inactive") {
        void releaseSelection();
        setCurrent(null);
      }
    });
    return () => {
      focused.current = false;
      subscription.remove();
      void releaseSelection();
    };
  }, [releaseSelection]));

  async function toggle(track: Track) {
    if (!focused.current || AppState.currentState === "background" || AppState.currentState === "inactive") return;
    const wasSelected = selection.current?.track === track.id;
    const previousCleanup = releaseSelection();
    setError("");
    if (wasSelected) {
      setCurrent(null);
      return;
    }

    const request: Selection = { track: track.id, sound: null };
    selection.current = request;
    setCurrent(track.id);
    let loadingSound: Audio.Sound | null = null;
    try {
      await previousCleanup;
      if (selection.current !== request) return;
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        interruptionModeIOS: InterruptionModeIOS.DoNotMix,
        shouldDuckAndroid: true,
        interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
        playThroughEarpieceAndroid: false,
        allowsRecordingIOS: false,
      }).catch(() => {}); // Some platforms play media without supporting audio mode changes.
      if (selection.current !== request) return;
      loadingSound = new Audio.Sound();
      await loadingSound.loadAsync(track.source, { shouldPlay: false, isLooping: true });
      if (selection.current !== request) return;
      const ready = loadingSound;
      request.sound = ready;
      loadingSound = null; // Blur, Stop and track changes now own this sound.
      await ready.setStatusAsync({ shouldPlay: true });
    } catch {
      if (selection.current === request) {
        void releaseSelection();
        setCurrent(null);
        setError("Sound could not play. Tap a track to try again.");
      }
    } finally {
      if (loadingSound) await loadingSound.unloadAsync().catch(() => {});
    }
  }

  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
        {TRACKS.map(track => (
          <Pressable
            key={track.id}
            accessibilityRole="button"
            accessibilityState={{ selected: current === track.id }}
            onPress={() => void toggle(track)}
            style={({ pressed }) => ({
              paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999,
              backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#00e5ff",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ color: current === track.id ? "#111111" : "#222222", fontWeight: "600" }}>
              {current === track.id ? `Stop ${track.title}` : `Play ${track.title}`}
            </Text>
          </Pressable>
        ))}
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: "#612c43", textAlign: "center" }}>{error}</Text>}
    </View>
  );
}
