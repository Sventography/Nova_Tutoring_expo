import { detectPitch, type PitchReading } from "./pitchDetector";

export type MicAccessState = "granted" | "denied" | "unavailable";

export type LivePitchHandler = (reading: PitchReading, timeMs: number) => void;

export type MicSession = {
  stop: () => Promise<void>;
};

type BrowserMedia = {
  mediaDevices?: {
    getUserMedia?: (constraints: { audio: boolean }) => Promise<MediaStreamLike>;
  };
};

type MediaStreamLike = {
  getTracks: () => Array<{ stop: () => void }>;
};

type AudioContextLike = {
  sampleRate: number;
  state?: string;
  resume?: () => Promise<void>;
  createMediaStreamSource: (stream: MediaStreamLike) => { connect: (node: AnalyserLike) => void };
  createAnalyser: () => AnalyserLike;
  close: () => Promise<void>;
};

type AnalyserLike = {
  fftSize: number;
  getFloatTimeDomainData: (buffer: Float32Array) => void;
};

export async function peekSingingMicAccess(): Promise<MicAccessState> {
  const permissions = (globalThis as typeof globalThis & {
    navigator?: { permissions?: { query?: (desc: { name: string }) => Promise<{ state?: string }> } };
  }).navigator?.permissions;
  if (!permissions?.query) return "unavailable";
  try {
    const status = await permissions.query({ name: "microphone" });
    if (status.state === "granted") return "granted";
    if (status.state === "denied") return "denied";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function requestSingingMicAccess(): Promise<MicAccessState> {
  const media = (globalThis as typeof globalThis & { navigator?: BrowserMedia }).navigator?.mediaDevices;
  if (!media?.getUserMedia) return "unavailable";
  try {
    const stream = await media.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return "granted";
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String((error as { name?: string }).name) : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") return "denied";
    return "unavailable";
  }
}

let startLock: Promise<void> = Promise.resolve();
let activeSession: MicSession | null = null;
let starting = false;

async function withStartLock<T>(work: () => Promise<T>): Promise<T> {
  let release: () => void = () => {};
  const previous = startLock;
  startLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous.catch(() => {});
  try {
    return await work();
  } finally {
    release();
  }
}

export async function startMicSession(onPitch: LivePitchHandler): Promise<MicSession> {
  return withStartLock(() => startMicSessionUnlocked(onPitch));
}

async function startMicSessionUnlocked(onPitch: LivePitchHandler): Promise<MicSession> {
  if (starting) throw new Error("Microphone is already starting.");
  starting = true;
  try {
    if (activeSession) {
      const previous = activeSession;
      activeSession = null;
      await previous.stop().catch(() => {});
    }
    const session = await openWebMicSession(onPitch);
    activeSession = session;
    return session;
  } finally {
    starting = false;
  }
}

async function openWebMicSession(onPitch: LivePitchHandler): Promise<MicSession> {
  const media = (globalThis as typeof globalThis & { navigator?: BrowserMedia }).navigator?.mediaDevices;
  const AudioContextCtor = (globalThis as typeof globalThis & {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  }).AudioContext ?? (globalThis as typeof globalThis & { webkitAudioContext?: new () => AudioContextLike }).webkitAudioContext;
  if (!media?.getUserMedia || !AudioContextCtor) {
    throw new Error("Microphone is unavailable.");
  }

  let stream: MediaStreamLike;
  try {
    stream = await media.getUserMedia({ audio: true });
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String((error as { name?: string }).name) : "";
    throw new Error(name === "NotAllowedError" || name === "PermissionDeniedError"
      ? "Microphone permission was declined."
      : "Microphone is unavailable.");
  }

  let context: AudioContextLike | undefined;
  let analyser: AnalyserLike;
  let frame: Float32Array;
  try {
    context = new AudioContextCtor();
    if (context.state === "suspended") await context.resume?.();
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    frame = new Float32Array(analyser.fftSize);
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    await context?.close().catch(() => {});
    throw error;
  }
  const startedAt = Date.now();
  let closed = false;
  const timer = setInterval(() => {
    if (closed) return;
    analyser.getFloatTimeDomainData(frame);
    onPitch(detectPitch(frame, context.sampleRate), Date.now() - startedAt);
  }, 50);

  const session: MicSession = {
    async stop() {
      closed = true;
      clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      await context.close().catch(() => {});
      if (activeSession === session) activeSession = null;
    },
  };
  return session;
}
