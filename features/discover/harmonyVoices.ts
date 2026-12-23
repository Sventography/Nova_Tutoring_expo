import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { enablePlaybackAudio } from "../../app/_lib/askVoice";
import { harmonyWave, pluckWave, waveBase64, type TeachingInstrument } from "../../app/_lib/harmonyAudio";

let fileCounter = 0;

/** One player per audible pitch. A new note never stops the other strings or keys. */
async function loadVoice(instrument: TeachingInstrument, midi: number) {
  const data = waveBase64(instrument === "keyboard" ? harmonyWave([midi - 60]) : pluckWave(midi));
  const sound = new Audio.Sound();
  let file: string | null = null;
  async function dispose() {
    await sound.unloadAsync().catch(() => {});
    if (file) await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
  }
  try {
    if (Platform.OS !== "web") {
      if (!FileSystem.cacheDirectory) throw new Error("Audio cache unavailable");
      file = FileSystem.cacheDirectory + "nova-harmony-" + Date.now() + "-" + (++fileCounter) + ".wav";
      await FileSystem.writeAsStringAsync(file, data, { encoding: FileSystem.EncodingType.Base64 });
    }
    await sound.loadAsync(
      { uri: file ?? "data:audio/wav;base64," + data },
      { shouldPlay: false, isLooping: false, volume: 0.58 },
    );
    return { sound, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

export class HarmonyVoices {
  private voices = new Map<number, ReturnType<typeof loadVoice>>();
  private route?: Promise<void>;
  private closed = false;
  private sequence = 0;

  constructor(private readonly instrument: TeachingInstrument) {}

  private voice(midi: number) {
    let loading = this.voices.get(midi);
    if (!loading) {
      loading = loadVoice(this.instrument, midi);
      this.voices.set(midi, loading);
      loading.catch(() => {
        if (this.voices.get(midi) === loading) this.voices.delete(midi);
      });
    }
    return loading;
  }

  /** Warm one note at a time without taking audio focus or playing on screen entry. */
  async warm(notes: number[]) {
    for (const midi of notes) {
      if (this.closed) return;
      await this.voice(midi).catch(() => {});
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  async play(notes: number[], gapMs: number, onStart: (midi: number) => void) {
    if (this.closed || !notes.length) return;
    const sequence = this.sequence;
    const valid = () => !this.closed && sequence === this.sequence;
    // Use the same serialized audio session as Ask. In particular, exit iOS
    // recording mode and allow the learner's explicit tap to play in silent mode.
    if (!this.route) {
      this.route = Platform.OS === "web" ? Promise.resolve() : enablePlaybackAudio().catch(error => {
        this.route = undefined;
        throw error;
      });
    }
    const [voices] = await Promise.all([Promise.all(notes.map(midi => this.voice(midi))), this.route]);
    await Promise.all(voices.map(async (voice, i) => {
      if (i && gapMs) await new Promise(resolve => setTimeout(resolve, i * gapMs));
      if (!valid()) return;
      try {
        const status = await voice.sound.replayAsync({});
        if (!status.isLoaded) throw new Error("Playback unavailable");
        if (valid()) onStart(notes[i]);
      } catch (error) {
        if (valid() && (await this.voices.get(notes[i])) === voice) {
          this.voices.delete(notes[i]);
          await voice.dispose();
        }
        throw error;
      }
    }));
  }

  stop() {
    this.sequence++;
    for (const voice of this.voices.values()) void voice.then(v => v.sound.stopAsync()).catch(() => {});
  }

  close() {
    this.closed = true;
    for (const voice of this.voices.values()) void voice.then(v => v.dispose()).catch(() => {});
    this.voices.clear();
  }
}
