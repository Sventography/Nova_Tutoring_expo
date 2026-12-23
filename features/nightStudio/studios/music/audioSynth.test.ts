import {
  playMidiChord,
  playToneHz,
  setNativeSynthRuntimeForTests,
  synthChordWav,
  type NativeSoundHandle,
  type NativeSynthRuntime,
} from "./audioSynth";

function readInt16(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt16(offset, true);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

describe("audioSynth native chord mix and generation guard", () => {
  afterEach(() => {
    setNativeSynthRuntimeForTests(null);
  });

  it("mixes multiple frequencies into a valid non-clipping 16-bit PCM WAV", () => {
    const wav = synthChordWav([261.63, 329.63, 392], 200, 0.18, 16000);
    expect(ascii(wav, 0, 4)).toBe("RIFF");
    expect(ascii(wav, 8, 4)).toBe("WAVE");
    expect(wav.length).toBe(44 + Math.round(16000 * 0.2) * 2);
    let peak = 0;
    for (let offset = 44; offset < wav.length; offset += 2) {
      peak = Math.max(peak, Math.abs(readInt16(wav, offset)));
    }
    expect(peak).toBeGreaterThan(1000);
    expect(peak).toBeLessThanOrEqual(32767);
    const single = synthChordWav([440], 200, 0.18, 16000);
    expect(single.length).toBe(wav.length);
  });

  it("unloads superseded native sounds and deletes temp wav files on rapid plays and chords", async () => {
    const liveSounds = new Set<NativeSoundHandle>();
    const liveFiles = new Set<string>();
    const unloaded: NativeSoundHandle[] = [];
    const deleted: string[] = [];
    let created = 0;
    let writes = 0;

    const runtime: NativeSynthRuntime = {
      cacheDirectory: "file:///cache/",
      async writeFile(uri) {
        writes += 1;
        liveFiles.add(uri);
        await new Promise((resolve) => setTimeout(resolve, 30));
      },
      async deleteFile(uri) {
        liveFiles.delete(uri);
        deleted.push(uri);
      },
      async createSound() {
        created += 1;
        const sound: NativeSoundHandle = {
          async unloadAsync() {
            liveSounds.delete(sound);
            unloaded.push(sound);
          },
          async stopAndUnloadAsync() {
            liveSounds.delete(sound);
            unloaded.push(sound);
          },
        };
        liveSounds.add(sound);
        await new Promise((resolve) => setTimeout(resolve, 20));
        return sound;
      },
    };
    setNativeSynthRuntimeForTests(runtime);

    const first = playToneHz(440, 120, 0.12);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = playToneHz(494, 120, 0.12);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const chord = playMidiChord([60, 64, 67], 180);
    const results = await Promise.all([first, second, chord]);

    expect(writes).toBeGreaterThanOrEqual(2);
    expect(created).toBeGreaterThanOrEqual(1);
    expect(created).toBeLessThan(6);
    expect(liveSounds.size).toBeLessThanOrEqual(1);
    expect(liveFiles.size).toBeLessThanOrEqual(1);
    expect(deleted.length).toBeGreaterThan(0);
    expect(results[2]).toBe(true);
  });

  it("plays a native chord as one mixed wav instead of one sound per note", async () => {
    let created = 0;
    setNativeSynthRuntimeForTests({
      cacheDirectory: "file:///cache/",
      async writeFile() {},
      async deleteFile() {},
      async createSound() {
        created += 1;
        return { unloadAsync: async () => {} };
      },
    });
    await expect(playMidiChord([60, 64, 67, 72], 180)).resolves.toBe(true);
    expect(created).toBe(1);
  });
});
