// Original synthesized teaching tones. No recorded music or remote audio.
// 44.1 kHz physical-modeling WAVs: piano hammer + inharmonic partials, guitar
// Karplus-Strong pluck with body resonance. Buffers are cached so a repeated
// tap never resynthesizes.
export const TONE_SAMPLE_RATE = 44100;
export const TONE_SECONDS = 2.0;
export const TONE_ASSET_BYTES = 0;

const toneCache = new Map<string, Uint8Array>();

export function harmonyWave(keys: readonly number[]): Uint8Array {
 if(keys.length<1||keys.length>3||new Set(keys).size!==keys.length||!keys.every(k=>Number.isInteger(k)&&k>=0&&k<=12))throw new Error("Invalid tone keys");
 return cachedWave("keyboard:" + keys.join(","), keys.map(k => 60 + k), "keyboard");
}

// Open strings, ordered low to high, in standard tuning.
export const GUITAR_STRINGS = [
 {name:"E2",midi:40}, {name:"A2",midi:45}, {name:"D3",midi:50},
 {name:"G3",midi:55}, {name:"B3",midi:59}, {name:"E4",midi:64},
] as const;
export type TeachingInstrument = "keyboard" | "guitar";
export function midiFrequency(note:number):number {
 if(!Number.isInteger(note)||note<0||note>127)throw new Error("Invalid MIDI note");
 return 440*Math.pow(2,(note-69)/12);
}
export function guitarWave(note:number):Uint8Array {
 if(!GUITAR_STRINGS.some(string=>string.midi===note))throw new Error("Invalid open string");
 return cachedWave("guitar:" + note, [note], "guitar");
}

export function cachedTeachingTones(): number {
 return toneCache.size;
}

function cachedWave(key: string, notes: readonly number[], instrument: TeachingInstrument): Uint8Array {
 const hit = toneCache.get(key);
 if (hit) return hit;
 const bytes = teachingWave(notes, instrument);
 toneCache.set(key, bytes);
 return bytes;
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

function writeWav(pcm: Float32Array): Uint8Array {
 const bytes = new Uint8Array(44 + pcm.length * 2);
 const view = new DataView(bytes.buffer);
 const tag = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
 tag(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); tag(8, "WAVE");
 tag(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
 view.setUint16(22, 1, true); view.setUint32(24, TONE_SAMPLE_RATE, true);
 view.setUint32(28, TONE_SAMPLE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
 tag(36, "data"); view.setUint32(40, pcm.length * 2, true);
 pcm[0] = 0;
 pcm[pcm.length - 1] = 0;
 for (let i = 0; i < pcm.length; i++) {
  const sample = Math.max(-1, Math.min(1, pcm[i]));
  view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
 }
 return bytes;
}

function pianoTone(midi: number, samples: number): Float32Array {
 const freq = midiFrequency(midi);
 const out = new Float32Array(samples);
 const random = mulberry32(0x51a0 + midi * 17);
 const B = 0.00012 + 0.00028 * Math.max(0, (midi - 48) / 36);
 const partials = Math.min(18, Math.max(8, Math.floor(TONE_SAMPLE_RATE / (2.15 * freq))));
 const amp: number[] = [];
 const omega: number[] = [];
 const decay: number[] = [];
 for (let n = 1; n <= partials; n++) {
  const stretch = Math.sqrt(1 + B * n * n);
  const partialHz = n * freq * stretch;
  if (partialHz >= TONE_SAMPLE_RATE * 0.46) break;
  const hammer = n === 1 ? 1 : (0.92 / Math.pow(n, 0.88)) * Math.exp(-0.018 * n);
  amp.push(hammer);
  omega.push(2 * Math.PI * partialHz / TONE_SAMPLE_RATE);
  decay.push(Math.exp(-(0.42 + 0.22 * n + freq / 2400) / TONE_SAMPLE_RATE));
 }
 const phase = new Float64Array(amp.length);
 const level = Float64Array.from(amp);
 const body = [
  { w: 2 * Math.PI * 98 / TONE_SAMPLE_RATE, r: 0.972, g: 0.028 },
  { w: 2 * Math.PI * 196 / TONE_SAMPLE_RATE, r: 0.968, g: 0.022 },
  { w: 2 * Math.PI * 312 / TONE_SAMPLE_RATE, r: 0.964, g: 0.016 },
  { w: 2 * Math.PI * 440 / TONE_SAMPLE_RATE, r: 0.960, g: 0.012 },
 ];
 const y1 = [0, 0, 0, 0];
 const y2 = [0, 0, 0, 0];
 let low = 0;
 const attack = Math.max(1, Math.floor(TONE_SAMPLE_RATE * 0.004));
 const release = Math.floor(TONE_SAMPLE_RATE * 0.22);
 for (let i = 0; i < samples; i++) {
  const t = i / TONE_SAMPLE_RATE;
  let dry = 0;
  for (let p = 0; p < amp.length; p++) {
   dry += level[p] * Math.sin(phase[p]);
   phase[p] += omega[p];
   level[p] *= decay[p];
  }
  if (i < TONE_SAMPLE_RATE * 0.014) {
   dry += (random() * 2 - 1) * Math.exp(-t * 180) * 0.55;
  }
  let reson = 0;
  for (let b = 0; b < body.length; b++) {
   const next = dry + 2 * body[b].r * Math.cos(body[b].w) * y1[b] - body[b].r * body[b].r * y2[b];
   y2[b] = y1[b];
   y1[b] = next;
   reson += body[b].g * (1 - body[b].r) * next;
  }
  const mixed = dry + reson;
  const cutoff = 2800 + 8200 * Math.exp(-0.7 * t);
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / TONE_SAMPLE_RATE);
  low += alpha * (mixed - low);
  const warm = low * 0.28 + mixed * 0.72;
  const envAttack = Math.min(1, i / attack);
  const envDecay = 0.42 + 0.58 * Math.exp(-1.35 * t);
  const envRelease = i > samples - release ? (samples - 1 - i) / release : 1;
  out[i] = warm * envAttack * envDecay * envRelease;
 }
 return out;
}

function guitarTone(midi: number, samples: number): Float32Array {
 const freq = midiFrequency(midi);
 const period = TONE_SAMPLE_RATE / freq;
 const length = Math.max(8, Math.ceil(period));
 const random = mulberry32(0x67e1 + midi * 29);
 const delay = new Float32Array(length);
 const brightness = Math.min(0.92, 0.28 + (midi - 38) / 70);
 let previous = 0;
 const smooth = 1 - brightness;
 for (let i = 0; i < length; i++) {
  const noise = random() * 2 - 1;
  previous = previous * smooth + noise * brightness;
  const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1));
  delay[i] = previous * hann;
 }
 delay[0] = (delay[0] + 0.9) * 0.5;
 const pick = Math.max(1, Math.floor(length / 6));
 for (let i = length - 1; i >= pick; i--) delay[i] -= 0.38 * delay[i - pick];

 const out = new Float32Array(samples);
 let write = 0;
 const loss = 0.9968 - Math.max(0, midi - 52) * 0.00004;
 let allpass = 0;
 const stiffness = 0.18 + Math.max(0, 64 - midi) * 0.004;
 for (let i = 0; i < samples; i++) {
  let read = write - period;
  read %= length;
  if (read < 0) read += length;
  const index = Math.floor(read);
  const fraction = read - index;
  const nextIndex = index + 1 === length ? 0 : index + 1;
  const delayed = delay[index] * (1 - fraction) + delay[nextIndex] * fraction;
  const dispersed = stiffness * delayed + allpass - stiffness * allpass;
  allpass = delayed;
  const sample = dispersed * loss;
  delay[write] = sample;
  out[i] = sample;
  write += 1;
  if (write === length) write = 0;
 }

 const body = [
  { w: 2 * Math.PI * 110 / TONE_SAMPLE_RATE, r: 0.988, g: 0.08 },
  { w: 2 * Math.PI * 214 / TONE_SAMPLE_RATE, r: 0.984, g: 0.055 },
  { w: 2 * Math.PI * 330 / TONE_SAMPLE_RATE, r: 0.980, g: 0.035 },
 ];
 const y1 = [0, 0, 0];
 const y2 = [0, 0, 0];
 let low = 0;
 const attack = Math.max(1, Math.floor(TONE_SAMPLE_RATE * 0.002));
 const release = Math.floor(TONE_SAMPLE_RATE * 0.16);
 for (let i = 0; i < samples; i++) {
  const t = i / TONE_SAMPLE_RATE;
  let reson = 0;
  for (let b = 0; b < body.length; b++) {
   const next = out[i] + 2 * body[b].r * Math.cos(body[b].w) * y1[b] - body[b].r * body[b].r * y2[b];
   y2[b] = y1[b];
   y1[b] = next;
   reson += body[b].g * (1 - body[b].r) * next;
  }
  const mixed = out[i] + reson;
  const cutoff = 1200 + 4800 * Math.exp(-1.6 * t) * brightness;
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / TONE_SAMPLE_RATE);
  low += alpha * (mixed - low);
  const envAttack = Math.min(1, i / attack);
  const envRelease = i > samples - release ? (samples - 1 - i) / release : 1;
  out[i] = (low * 0.74 + mixed * 0.26) * envAttack * envRelease * Math.exp(-0.42 * t);
 }
 if (samples > 8) {
  const click = Math.min(samples, Math.floor(TONE_SAMPLE_RATE * 0.006));
  for (let i = 0; i < click; i++) {
   out[i] += (random() * 2 - 1) * (1 - i / click) * 0.18;
  }
 }
 return out;
}

function teachingWave(notes: readonly number[], instrument: TeachingInstrument): Uint8Array {
 const samples = Math.round(TONE_SAMPLE_RATE * TONE_SECONDS);
 const mix = new Float32Array(samples);
 for (const note of notes) {
  const voice = instrument === "guitar" ? guitarTone(note, samples) : pianoTone(note, samples);
  for (let i = 0; i < samples; i++) mix[i] += voice[i];
 }
 const scale = 1 / notes.length;
 let peak = 0;
 for (let i = 0; i < samples; i++) {
  mix[i] *= scale;
  const value = Math.abs(mix[i]);
  if (value > peak) peak = value;
 }
 const gain = peak > 0 ? 0.18 / peak : 0;
 for (let i = 0; i < samples; i++) mix[i] *= gain;
 return writeWav(mix);
}

export function waveBase64(bytes: Uint8Array): string {
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 let result="";
 for(let i=0;i<bytes.length;i+=3){
  const x=bytes[i],y=bytes[i+1]??0,z=bytes[i+2]??0;
  result+=alphabet[x>>2]+alphabet[((x&3)<<4)|(y>>4)]+(i+1<bytes.length?alphabet[((y&15)<<2)|(z>>6)]:"=")+(i+2<bytes.length?alphabet[z&63]:"=");
 }
 return result;
}

// Strings run from bass to treble. Use movable barre shapes so a major/minor
// comparison changes just the third, without changing the rest of the voicing.
export const TUNINGS = {
  Standard: GUITAR_STRINGS.map(s => s.midi),
  "Drop D": [38, 45, 50, 55, 59, 64],
  "D standard": [38, 43, 48, 53, 57, 62],
} as const;
export type GuitarTuning = keyof typeof TUNINGS;
export type GuitarString = { fret: number; midi: number | null };
const majorShape: Record<number, readonly number[]> = {
  0: [-1, 3, 5, 5, 5, 3], // C
  2: [-1, 5, 7, 7, 7, 5], // D
  5: [1, 3, 3, 2, 1, 1],  // F
};

export function guitarVoicing(tuning: GuitarTuning, chord: readonly number[] | null): GuitarString[] {
  if (!chord) return TUNINGS[tuning].map(midi => ({ fret: 0, midi }));
  const [root, third, fifth] = chord;
  const shape = majorShape[root];
  if (!shape || chord.length !== 3 || ![3, 4].includes(third - root) || fifth - root !== 7) {
    throw new Error("Unsupported guitar triad");
  }
  return shape.map((fret, index) => {
    if (fret < 0) return { fret: -1, midi: null };
    const pitch = GUITAR_STRINGS[index].midi + fret;
    const midi = pitch % 12 === root + 4 ? pitch + (third - root - 4) : pitch;
    // Preserve the requested chord after retuning by moving the finger.
    return { midi, fret: midi - TUNINGS[tuning][index] };
  });
}

export function pluckWave(midi: number): Uint8Array {
  if (!Number.isInteger(midi) || midi < 38 || midi > 76) throw new Error("Invalid guitar pitch");
  return cachedWave("pluck:" + midi, [midi], "guitar");
}

export const WHITE_KEYS = [0, 2, 4, 5, 7, 9, 11, 12] as const;
export const BLACK_KEYS = [
  { key: 1, between: 1 }, { key: 3, between: 2 }, { key: 6, between: 4 },
  { key: 8, between: 5 }, { key: 10, between: 6 },
] as const;
export const BLACK_WIDTH = 0.08;
export const BLACK_HEIGHT = 0.57;

/** Normalized coordinates. Black keys cover only the top part of adjacent whites. */
export function keyAt(x: number, y: number): number | null {
  if (!(x >= 0 && x < 1 && y >= 0 && y < 1)) return null;
  if (y < BLACK_HEIGHT) {
    const black = BLACK_KEYS.find(k => Math.abs(x - k.between / WHITE_KEYS.length) < BLACK_WIDTH / 2);
    if (black) return black.key;
  }
  return WHITE_KEYS[Math.floor(x * WHITE_KEYS.length)];
}

/** Include strings skipped by a fast swipe and avoid retriggering on tiny moves. */
export function strumAcross(from: number | undefined, to: number): number[] {
  if (from == null) return [to];
  const direction = Math.sign(to - from);
  return Array.from({ length: Math.abs(to - from) }, (_, i) => from + direction * (i + 1));
}
