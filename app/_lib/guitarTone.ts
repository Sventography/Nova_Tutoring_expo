// Original Karplus–Strong plucked-string tones for the Night Studio guitar.
//
// The method was published by Kevin Karplus and Alex Strong, "Digital Synthesis
// of Plucked-String and Drum Timbres," Computer Music Journal 7(2), 1983.
// U.S. patent 4,649,783 on the algorithm expired in 2004. This file is an
// original implementation: it bundles no recorded samples and adds no audio assets.
//
// Open strings are rendered once when the guitar screen opens, then fretted
// notes are the same buffer played back faster. Nothing here is kept after exit.

export const GUITAR_SAMPLE_RATE = 22050;
export const GUITAR_TONE_SECONDS = 0.72;
export const GUITAR_ASSET_BYTES = 0;
export const OPEN_STRING_MIDI = [40, 45, 50, 55, 59, 64] as const;

export const GUITAR_TONE_SOURCE =
  "Original Karplus-Strong plucked-string synthesis (Karplus & Strong, Computer Music Journal, 1983; U.S. patent 4,649,783, expired 2004). No recorded samples.";

const SEEDS = [101, 211, 307, 401, 503, 601];
const BRIGHTNESS = [0.22, 0.34, 0.46, 0.58, 0.72, 0.86];
const LOSS = [0.9925, 0.9935, 0.9945, 0.9955, 0.9964, 0.9972];

export function midiHz(midi: number): number {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) throw new Error("Invalid MIDI note");
  return 440 * 2 ** ((midi - 69) / 12);
}

export function guitarBufferBytes(): number {
  const samples = Math.floor(GUITAR_SAMPLE_RATE * GUITAR_TONE_SECONDS);
  return OPEN_STRING_MIDI.length * (44 + samples * 2);
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function renderPluck(frequency: number, seed: number, brightness: number, loss: number): Float32Array {
  const period = GUITAR_SAMPLE_RATE / frequency;
  const length = Math.max(8, Math.ceil(period));
  const random = mulberry32(seed);
  const delay = new Float32Array(length);
  let previous = 0;
  const smooth = 1 - brightness;
  for (let i = 0; i < length; i += 1) {
    const noise = random() * 2 - 1;
    previous = previous * smooth + noise * brightness;
    const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1));
    delay[i] = previous * hann;
  }
  delay[0] = (delay[0] + 0.85) * 0.5;
  const pick = Math.max(1, Math.floor(length / 5));
  for (let i = length - 1; i >= pick; i -= 1) delay[i] -= 0.42 * delay[i - pick];

  const samples = Math.floor(GUITAR_SAMPLE_RATE * GUITAR_TONE_SECONDS);
  const out = new Float32Array(samples);
  let write = 0;
  for (let i = 0; i < samples; i += 1) {
    let read = write - period;
    read %= length;
    if (read < 0) read += length;
    const index = Math.floor(read);
    const fraction = read - index;
    const nextIndex = index + 1 === length ? 0 : index + 1;
    const delayed = delay[index] * (1 - fraction) + delay[nextIndex] * fraction;
    const sample = delayed * loss;
    delay[write] = sample;
    out[i] = sample;
    write += 1;
    if (write === length) write = 0;
  }

  const cutoff = 1400 + brightness * 5200;
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / GUITAR_SAMPLE_RATE);
  let low = 0;
  for (let i = 0; i < samples; i += 1) {
    low += alpha * (out[i] - low);
    out[i] = low * 0.72 + out[i] * 0.28;
  }

  const attack = Math.floor(GUITAR_SAMPLE_RATE * 0.002);
  for (let i = 0; i < attack; i += 1) out[i] *= i / attack;
  const release = Math.floor(GUITAR_SAMPLE_RATE * 0.045);
  for (let i = 0; i < release; i += 1) out[samples - 1 - i] *= i / release;
  out[0] = 0;
  out[samples - 1] = 0;

  let peak = 0;
  for (let i = 0; i < samples; i += 1) {
    const value = Math.abs(out[i]);
    if (value > peak) peak = value;
  }
  const gain = peak > 0 ? 0.46 / peak : 0;
  for (let i = 0; i < samples; i += 1) out[i] *= gain;
  return out;
}

export function synthesizeString(index: number): Uint8Array {
  if (!Number.isInteger(index) || index < 0 || index >= OPEN_STRING_MIDI.length) {
    throw new Error("Invalid open string");
  }
  const pcm = renderPluck(midiHz(OPEN_STRING_MIDI[index]), SEEDS[index], BRIGHTNESS[index], LOSS[index]);
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) bytes[at + i] = text.charCodeAt(i);
  };
  tag(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, GUITAR_SAMPLE_RATE, true);
  view.setUint32(28, GUITAR_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, (sample * 32767) | 0, true);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const parts: string[] = [];
  let slice = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const x = bytes[i];
    const y = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const z = i + 2 < bytes.length ? bytes[i + 2] : 0;
    slice += alphabet[x >> 2]
      + alphabet[((x & 3) << 4) | (y >> 4)]
      + (i + 1 < bytes.length ? alphabet[((y & 15) << 2) | (z >> 6)] : "=")
      + (i + 2 < bytes.length ? alphabet[z & 63] : "=");
    if (slice.length >= 8192) {
      parts.push(slice);
      slice = "";
    }
  }
  if (slice) parts.push(slice);
  return parts.join("");
}
