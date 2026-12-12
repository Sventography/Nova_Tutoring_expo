import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { playbackRate } from "../_lib/guitarNeck";
import { bytesToBase64, synthesizeString } from "../_lib/guitarTone";

const SILENT: Array<Audio.Sound | null> = [null, null, null, null, null, null];

async function uriFor(session: string, index: number, wav: Uint8Array, files: string[]): Promise<string> {
  const encoded = bytesToBase64(wav);
  if (Platform.OS === "web" || !FileSystem.cacheDirectory) return "data:audio/wav;base64," + encoded;
  const file = FileSystem.cacheDirectory + "nova-guitar-" + session + "-" + index + ".wav";
  await FileSystem.writeAsStringAsync(file, encoded, { encoding: FileSystem.EncodingType.Base64 });
  files.push(file);
  return file;
}

/**
 * Six open-string voices, created on mount and released on unmount.
 * Fretted notes reuse a voice at a faster playback rate.
 */
export function useGuitarVoices(): {
  readyCount: number;
  failed: boolean;
  done: boolean;
  play: (stringIndex: number, fret: number) => boolean;
} {
  const sounds = useRef<Array<Audio.Sound | null>>(SILENT.slice());
  const generation = useRef([0, 0, 0, 0, 0, 0]);
  const [readyCount, setReadyCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancel = false;
    const files: string[] = [];
    const created: Audio.Sound[] = [];
    const session = Date.now().toString(36);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          await Audio.setAudioModeAsync({
            playsInSilentModeIOS: true,
            allowsRecordingIOS: false,
            staysActiveInBackground: false,
            shouldDuckAndroid: true,
            playThroughEarpieceAndroid: false,
            interruptionModeIOS: InterruptionModeIOS.DuckOthers,
            interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
          });
        } catch {
          /* The neck still works if the session cannot change audio mode. */
        }
        if (cancel) return;
        let loaded = 0;
        for (let index = 0; index < 6; index += 1) {
          if (cancel) return;
          try {
            const wav = synthesizeString(index);
            const uri = await uriFor(session, index, wav, files);
            if (cancel) return;
            const sound = new Audio.Sound();
            created.push(sound);
            await sound.loadAsync(
              { uri },
              { shouldPlay: false, isLooping: false, volume: 0.85, progressUpdateIntervalMillis: 800 },
            );
            if (cancel) return;
            sounds.current[index] = sound;
            loaded += 1;
            setReadyCount(loaded);
            await new Promise((resolve) => setTimeout(resolve, 0));
          } catch {
            /* Keep going so one quiet string does not mute the rest. */
          }
        }
        if (!cancel) {
          setDone(true);
          if (loaded === 0) setFailed(true);
        }
      })();
    }, 40);
    return () => {
      cancel = true;
      clearTimeout(timer);
      sounds.current = SILENT.slice();
      for (const sound of created) void sound.unloadAsync().catch(() => {});
      for (const file of files) void FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
    };
  }, []);

  const play = useCallback((stringIndex: number, fret: number) => {
    const sound = sounds.current[stringIndex];
    if (!sound) return false;
    const token = ++generation.current[stringIndex];
    void (async () => {
      try {
        await sound.setRateAsync(playbackRate(fret), false);
        if (generation.current[stringIndex] !== token) return;
        await sound.setPositionAsync(0);
        if (generation.current[stringIndex] !== token) return;
        await sound.playAsync();
      } catch {
        /* A missed pluck should not freeze the neck. */
      }
    })();
    return true;
  }, []);

  return { readyCount, failed, done, play };
}
