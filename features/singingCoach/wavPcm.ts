/** Decode a little-endian PCM WAV into mono Float32 samples. */

export type WavPcm = {
  sampleRate: number;
  samples: Float32Array;
};

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let i = 0; i < length; i++) text += String.fromCharCode(bytes[offset + i] ?? 0);
  return text;
}

export function parseWavPcm(bytes: Uint8Array): WavPcm | null {
  if (bytes.length < 44) return null;
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WAVE") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let sampleRate = 0;
  let channels = 1;
  let bits = 16;
  let dataOffset = -1;
  let dataSize = 0;
  let blockAlign = 2;
  while (offset + 8 <= bytes.length) {
    const chunk = ascii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (chunk === "fmt ") {
      const format = view.getUint16(start, true);
      channels = view.getUint16(start + 2, true) || 1;
      sampleRate = view.getUint32(start + 4, true);
      bits = view.getUint16(start + 14, true) || 16;
      blockAlign = view.getUint16(start + 12, true) || channels * Math.max(1, bits / 8);
      if (format !== 1) return null;
    } else if (chunk === "data") {
      dataOffset = start;
      const remaining = Math.max(0, bytes.length - start);
      // iOS often leaves the data chunk size at 0 while the WAV is still open.
      dataSize = size === 0 ? remaining : Math.min(size, remaining);
      break;
    }
    offset = start + size + (size % 2);
  }
  if (dataOffset < 0 || !(sampleRate > 0) || bits !== 16) return null;
  const align = Math.max(1, blockAlign);
  dataSize -= dataSize % align;
  const frameCount = Math.floor(dataSize / (2 * channels));
  const samples = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let mixed = 0;
    for (let channel = 0; channel < channels; channel++) {
      mixed += view.getInt16(dataOffset + (i * channels + channel) * 2, true) / 32768;
    }
    samples[i] = mixed / channels;
  }
  return { sampleRate, samples };
}

export function base64ToBytes(base64: string): Uint8Array {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const output = new Uint8Array((clean.length * 3) / 4 - padding);
  let out = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1]);
    const c = alphabet.indexOf(clean[i + 2]);
    const d = alphabet.indexOf(clean[i + 3]);
    const triple = (a << 18) | (b << 12) | ((c & 63) << 6) | (d & 63);
    if (out < output.length) output[out++] = (triple >> 16) & 255;
    if (out < output.length) output[out++] = (triple >> 8) & 255;
    if (out < output.length) output[out++] = triple & 255;
  }
  return output;
}
