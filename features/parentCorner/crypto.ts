// PIN material stays hashed. SHA-256 and PBKDF2 are implemented here so a
// short PIN is stretched the same way in Hermes and in the Node test runner.
// The JS path reuses buffers across PBKDF2 iterations so a 20,000-round PIN
// check does not allocate tens of thousands of typed arrays on the UI thread.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const ASYNC_CHUNK = 400;

function rotr(x: number, n: number) {
  return (x >>> n) | (x << (32 - n));
}

type ShaWorkspace = {
  w: Uint32Array;
  padded: Uint8Array;
  view: DataView;
};

function createShaWorkspace(): ShaWorkspace {
  const padded = new Uint8Array(256);
  return { w: new Uint32Array(64), padded, view: new DataView(padded.buffer) };
}

function ensurePad(workspace: ShaWorkspace, length: number) {
  if (workspace.padded.length >= length) return;
  let size = workspace.padded.length;
  while (size < length) size *= 2;
  workspace.padded = new Uint8Array(size);
  workspace.view = new DataView(workspace.padded.buffer);
}

function sha256Into(message: Uint8Array, out: Uint8Array, workspace: ShaWorkspace): void {
  const bitLength = message.length * 8;
  const withOne = message.length + 1;
  const zeroPad = (64 - ((withOne + 8) % 64)) % 64;
  const paddedLength = withOne + zeroPad + 8;
  ensurePad(workspace, paddedLength);
  const padded = workspace.padded;
  padded.fill(0, 0, paddedLength);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = workspace.view;
  const high = Math.floor(bitLength / 0x100000000);
  view.setUint32(paddedLength - 8, high);
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = workspace.w;

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const hashed = new DataView(out.buffer, out.byteOffset, 32);
  hashed.setUint32(0, h0);
  hashed.setUint32(4, h1);
  hashed.setUint32(8, h2);
  hashed.setUint32(12, h3);
  hashed.setUint32(16, h4);
  hashed.setUint32(20, h5);
  hashed.setUint32(24, h6);
  hashed.setUint32(28, h7);
}

export function sha256(message: Uint8Array): Uint8Array {
  const out = new Uint8Array(32);
  sha256Into(message, out, createShaWorkspace());
  return out;
}

type HmacWorkspace = {
  sha: ShaWorkspace;
  keyBlock: Uint8Array;
  ipad: Uint8Array;
  opad: Uint8Array;
  inner: Uint8Array;
  innerHash: Uint8Array;
  outer: Uint8Array;
};

function createHmacWorkspace(): HmacWorkspace {
  return {
    sha: createShaWorkspace(),
    keyBlock: new Uint8Array(64),
    ipad: new Uint8Array(64),
    opad: new Uint8Array(64),
    inner: new Uint8Array(96),
    innerHash: new Uint8Array(32),
    outer: new Uint8Array(96),
  };
}

function prepareHmacKey(key: Uint8Array, workspace: HmacWorkspace): void {
  workspace.keyBlock.fill(0);
  if (key.length > 64) {
    sha256Into(key, workspace.innerHash, workspace.sha);
    workspace.keyBlock.set(workspace.innerHash);
  } else {
    workspace.keyBlock.set(key);
  }
  for (let i = 0; i < 64; i += 1) {
    workspace.ipad[i] = workspace.keyBlock[i] ^ 0x36;
    workspace.opad[i] = workspace.keyBlock[i] ^ 0x5c;
  }
}

function hmacSha256Into(message: Uint8Array, out: Uint8Array, workspace: HmacWorkspace): void {
  const innerLength = 64 + message.length;
  if (workspace.inner.length < innerLength) workspace.inner = new Uint8Array(innerLength);
  workspace.inner.set(workspace.ipad);
  workspace.inner.set(message, 64);
  sha256Into(workspace.inner.subarray(0, innerLength), workspace.innerHash, workspace.sha);
  workspace.outer.set(workspace.opad);
  workspace.outer.set(workspace.innerHash, 64);
  sha256Into(workspace.outer, out, workspace.sha);
}

function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const workspace = createHmacWorkspace();
  prepareHmacKey(key, workspace);
  const out = new Uint8Array(32);
  hmacSha256Into(message, out, workspace);
  return out;
}

function validatePbkdf2(iterations: number, bytes: number) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error("PIN iterations are invalid.");
  if (!Number.isInteger(bytes) || bytes < 1 || bytes > 64) throw new Error("PIN length is invalid.");
}

function pbkdf2Sha256Js(
  password: string,
  salt: Uint8Array,
  iterations: number,
  bytes: number,
  yieldEvery = 0,
): Uint8Array | Promise<Uint8Array> {
  validatePbkdf2(iterations, bytes);
  const passwordBytes = new TextEncoder().encode(password);
  const blocks = Math.ceil(bytes / 32);
  const out = new Uint8Array(blocks * 32);
  const hmac = createHmacWorkspace();
  prepareHmacKey(passwordBytes, hmac);
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  const blockView = new DataView(first.buffer);
  const u = new Uint8Array(32);
  const t = new Uint8Array(32);

  const runBlock = (blockIndex: number, startIteration: number): number => {
    if (startIteration === 0) {
      blockView.setUint32(salt.length, blockIndex);
      hmacSha256Into(first, u, hmac);
      t.set(u);
      startIteration = 1;
    }
    const limit = yieldEvery > 0 ? Math.min(iterations, startIteration + yieldEvery) : iterations;
    for (let i = startIteration; i < limit; i += 1) {
      hmacSha256Into(u, u, hmac);
      for (let j = 0; j < 32; j += 1) t[j] ^= u[j];
    }
    if (limit >= iterations) out.set(t, (blockIndex - 1) * 32);
    return limit;
  };

  if (yieldEvery <= 0) {
    for (let blockIndex = 1; blockIndex <= blocks; blockIndex += 1) runBlock(blockIndex, 0);
    return out.slice(0, bytes);
  }

  return (async () => {
    for (let blockIndex = 1; blockIndex <= blocks; blockIndex += 1) {
      let done = 0;
      while (done < iterations) {
        done = runBlock(blockIndex, done);
        if (done < iterations) await yieldToEventLoop();
      }
    }
    return out.slice(0, bytes);
  })();
}

export function pbkdf2Sha256(password: string, salt: Uint8Array, iterations: number, bytes: number): Uint8Array {
  return pbkdf2Sha256Js(password, salt, iterations, bytes, 0) as Uint8Array;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function webCryptoSubtle(): SubtleCrypto | null {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.importKey !== "function" || typeof subtle.deriveBits !== "function") return null;
  return subtle;
}

async function pbkdf2Sha256WebCrypto(
  password: string,
  salt: Uint8Array,
  iterations: number,
  bytes: number,
): Promise<Uint8Array> {
  const subtle = webCryptoSubtle();
  if (!subtle) throw new Error("WebCrypto is unavailable.");
  const key = await subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    bytes * 8,
  );
  return new Uint8Array(bits);
}

export async function pbkdf2Sha256JsAsync(
  password: string,
  salt: Uint8Array,
  iterations: number,
  bytes: number,
): Promise<Uint8Array> {
  return pbkdf2Sha256Js(password, salt, iterations, bytes, ASYNC_CHUNK) as Promise<Uint8Array>;
}

export async function pbkdf2Sha256Async(
  password: string,
  salt: Uint8Array,
  iterations: number,
  bytes: number,
): Promise<Uint8Array> {
  validatePbkdf2(iterations, bytes);
  if (webCryptoSubtle()) {
    try {
      return await pbkdf2Sha256WebCrypto(password, salt, iterations, bytes);
    } catch {
      // Fall through to the chunked JS implementation used by Hermes.
    }
  }
  return pbkdf2Sha256JsAsync(password, salt, iterations, bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

export function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]*$/i.test(hex) || hex.length % 2 !== 0) throw new Error("PIN material is invalid.");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function hashesMatch(left: string, right: string): boolean {
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  const length = Math.max(a.length, b.length);
  let mismatch = a.length === b.length ? 0 : 1;
  for (let i = 0; i < length; i += 1) mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return mismatch === 0;
}
