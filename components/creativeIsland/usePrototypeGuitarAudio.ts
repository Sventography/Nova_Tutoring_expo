import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { bytesToBase64, synthesizeString } from "../../app/_lib/guitarTone";
import { createGuitarStrumScheduler, guitarRate, type GuitarTimedStrike, type GuitarTuningId } from "../../features/creativeIsland/guitar";

type Status = "idle" | "loading" | "ready" | "error";
type QueuedStrike = GuitarTimedStrike & {
  tuning: GuitarTuningId;
  generation: number;
  onPlayed?: (stringIndex: number, fret: number, audible: boolean) => void;
};

/**
 * Local plucked-string synthesis only. No microphone, rewards, or network.
 * WebAudio gives browser notes explicit pitch control; native reuses expo-av.
 */
export function usePrototypeGuitarAudio() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const mounted = useRef(true);
  const active = useRef(AppState.currentState === "active" || Platform.OS === "web");
  const lifetime = useRef(0);
  const initializing = useRef<Promise<boolean> | null>(null);
  const context = useRef<AudioContext | null>(null);
  const buffers = useRef<AudioBuffer[]>([]);
  const webVoices = useRef<Array<AudioBufferSourceNode | null>>(Array(6).fill(null));
  const sounds = useRef<Array<Audio.Sound | null>>(Array(6).fill(null));
  const createdSounds = useRef<Audio.Sound[]>([]);
  const files = useRef<string[]>([]);
  const tokens = useRef<number[]>(Array(6).fill(0));
  const queues = useRef<Promise<unknown>[]>(Array.from({ length: 6 }, () => Promise.resolve()));
  const strokeGeneration = useRef(0);
  const pluckCurrent = useRef<(tuning: GuitarTuningId, stringIndex: number, fret: number) => Promise<boolean>>(async () => false);
  const scheduled = useRef<ReturnType<typeof createGuitarStrumScheduler<QueuedStrike>> | null>(null);
  if (!scheduled.current) {
    scheduled.current = createGuitarStrumScheduler<QueuedStrike>((strike) => {
      if (!mounted.current || !active.current || strike.generation !== strokeGeneration.current) return;
      void pluckCurrent.current(strike.tuning, strike.stringIndex, strike.fret).then((audible) => {
        if (mounted.current && active.current && strike.generation === strokeGeneration.current) {
          strike.onPlayed?.(strike.stringIndex, strike.fret, audible);
        }
      });
    });
  }

  const cancelPending = useCallback(() => {
    strokeGeneration.current += 1;
    scheduled.current?.cancel();
  }, []);

  const damp = useCallback(() => {
    cancelPending();
    for (let index = 0; index < 6; index += 1) {
      tokens.current[index] += 1;
      const source = webVoices.current[index];
      webVoices.current[index] = null;
      if (source) {
        try { source.stop(); } catch { /* The note may have ended. */ }
        source.disconnect();
      }
      const sound = sounds.current[index];
      if (sound) {
        queues.current[index] = queues.current[index].catch(() => {}).then(() => sound.stopAsync()).catch(() => {});
      }
    }
  }, [cancelPending]);

  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener("change", (state) => {
      active.current = state === "active";
      if (!active.current) {
        damp();
        void context.current?.suspend().catch(() => {});
      }
    });
    const visibility = () => {
      if (typeof document !== "undefined") {
        active.current = document.visibilityState !== "hidden";
        if (!active.current) {
          damp();
          void context.current?.suspend().catch(() => {});
        }
      }
    };
    if (Platform.OS === "web" && typeof document !== "undefined") document.addEventListener("visibilitychange", visibility);
    return () => {
      mounted.current = false;
      lifetime.current += 1;
      subscription.remove();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", visibility);
      damp();
      const oldContext = context.current;
      context.current = null;
      if (oldContext) void oldContext.close().catch(() => {});
      for (const sound of createdSounds.current) void sound.unloadAsync().catch(() => {});
      for (const file of files.current) void FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
    };
  }, [damp]);

  const enable = useCallback((): Promise<boolean> => {
    if (!mounted.current || !active.current) return Promise.resolve(false);
    if (initializing.current) return initializing.current;
    if (context.current && buffers.current.length === 6) {
      return context.current.resume().then(() => { if (mounted.current) setError(""); return true; }).catch(() => {
        if (mounted.current) setError("Tap Enable sound again to allow audio.");
        return false;
      });
    }
    if (Platform.OS !== "web" && sounds.current.every(Boolean)) {
      setError("");
      return Promise.resolve(true);
    }
    const generation = ++lifetime.current;
    setStatus("loading");
    setError("");
    const task = (async () => {
      try {
        if (Platform.OS === "web") {
          const browser = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
          const Constructor = browser.AudioContext ?? browser.webkitAudioContext;
          if (!Constructor) throw new Error("This browser does not support instrument audio. Try Safari or Chrome.");
          const audio = new Constructor();
          context.current = audio;
          // Called before an await so Safari receives the user's sound-enable gesture.
          await audio.resume();
          const decoded: AudioBuffer[] = [];
          for (let index = 0; index < 6; index += 1) {
            const wav = synthesizeString(index);
            decoded.push(await audio.decodeAudioData(new Uint8Array(wav).buffer));
            if (!mounted.current || generation !== lifetime.current) {
              void audio.close().catch(() => {});
              return false;
            }
          }
          buffers.current = decoded;
        } else {
          await Audio.setAudioModeAsync({
            playsInSilentModeIOS: true,
            allowsRecordingIOS: false,
            staysActiveInBackground: false,
            shouldDuckAndroid: true,
            playThroughEarpieceAndroid: false,
            interruptionModeIOS: InterruptionModeIOS.DuckOthers,
            interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
          });
          const session = Date.now().toString(36) + "-" + generation;
          for (let index = 0; index < 6; index += 1) {
            if (!mounted.current || generation !== lifetime.current) return false;
            const wav = synthesizeString(index);
            const encoded = bytesToBase64(wav);
            let uri = "data:audio/wav;base64," + encoded;
            if (FileSystem.cacheDirectory) {
              uri = FileSystem.cacheDirectory + "nova-creative-guitar-" + session + "-" + index + ".wav";
              files.current.push(uri);
              await FileSystem.writeAsStringAsync(uri, encoded, { encoding: FileSystem.EncodingType.Base64 });
              if (!mounted.current || generation !== lifetime.current) {
                await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
                return false;
              }
            }
            const sound = new Audio.Sound();
            createdSounds.current.push(sound);
            await sound.loadAsync({ uri }, { shouldPlay: false, isLooping: false, volume: 0.32 });
            if (!mounted.current || generation !== lifetime.current) {
              await sound.unloadAsync().catch(() => {});
              return false;
            }
            sounds.current[index] = sound;
          }
        }
        if (!mounted.current || generation !== lifetime.current) return false;
        setStatus("ready");
        return true;
      } catch (cause) {
        if (!mounted.current || generation !== lifetime.current) return false;
        damp();
        const audio = context.current;
        context.current = null;
        buffers.current = [];
        if (audio) void audio.close().catch(() => {});
        for (const sound of createdSounds.current) void sound.unloadAsync().catch(() => {});
        createdSounds.current = [];
        sounds.current = Array(6).fill(null);
        for (const file of files.current) void FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
        files.current = [];
        setError(cause instanceof Error ? cause.message : "Audio could not start. You can still explore the fretboard.");
        setStatus("error");
        return false;
      }
    })();
    initializing.current = task;
    void task.finally(() => { if (initializing.current === task) initializing.current = null; });
    return task;
  }, [damp]);

  const pluck = useCallback(async (tuning: GuitarTuningId, stringIndex: number, fret: number): Promise<boolean> => {
    if (!mounted.current || !active.current || fret < 0) return false;
    const rate = guitarRate(tuning, stringIndex, fret);
    const token = ++tokens.current[stringIndex];
    if (Platform.OS === "web") {
      const audio = context.current;
      const buffer = buffers.current[stringIndex];
      if (!audio || !buffer) return false;
      try {
        if (audio.state !== "running") await audio.resume();
        if (!mounted.current || !active.current || token !== tokens.current[stringIndex]) return false;
        const old = webVoices.current[stringIndex];
        if (old) {
          try { old.stop(); } catch { /* Already ended. */ }
          old.disconnect();
        }
        const source = audio.createBufferSource();
        const gain = audio.createGain();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        // Six simultaneous strings stay below full-scale even at their sample peaks.
        gain.gain.value = 0.32;
        source.connect(gain);
        gain.connect(audio.destination);
        source.onended = () => {
          source.disconnect();
          gain.disconnect();
          if (webVoices.current[stringIndex] === source) webVoices.current[stringIndex] = null;
        };
        webVoices.current[stringIndex] = source;
        source.start();
        return true;
      } catch {
        if (mounted.current) setError("Audio paused. Tap Enable sound to try again.");
        return false;
      }
    }
    const sound = sounds.current[stringIndex];
    if (!sound) return false;
    let played = false;
    queues.current[stringIndex] = queues.current[stringIndex].catch(() => {}).then(async () => {
      if (!mounted.current || !active.current || token !== tokens.current[stringIndex]) return;
      await sound.setRateAsync(rate, false);
      if (!mounted.current || !active.current || token !== tokens.current[stringIndex]) return;
      await sound.setPositionAsync(0);
      if (!mounted.current || !active.current || token !== tokens.current[stringIndex]) return;
      await sound.playAsync();
      played = mounted.current && active.current && token === tokens.current[stringIndex];
    }).catch(() => {
      if (mounted.current) setError("That note could not play. Tap Enable sound to try again.");
    });
    await queues.current[stringIndex];
    return played;
  }, []);
  pluckCurrent.current = pluck;

  const playStroke = useCallback((tuning: GuitarTuningId, strikes: readonly GuitarTimedStrike[], onPlayed?: QueuedStrike["onPlayed"]) => {
    if (!mounted.current || !active.current) return;
    const generation = strokeGeneration.current;
    scheduled.current?.enqueue(strikes.map((strike) => ({ ...strike, tuning, generation, onPlayed })));
  }, []);

  return { status, error, enable, pluck, playStroke, cancelPending, damp };
}
