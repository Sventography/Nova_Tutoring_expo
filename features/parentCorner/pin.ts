import { bytesToHex, hashesMatch, hexToBytes, pbkdf2Sha256 } from "./crypto";

export const PIN_ITERATIONS = 20000;
export const PIN_BYTES = 32;

export type PinRecord = {
  accountId: string;
  pinHash: string;
  pinSalt: string;
  pinIterations: number;
  updatedAt: string;
  synced?: boolean;
};

export type PinGateState = "signed_out" | "setup" | "locked" | "unlocked";

const PIN_PATTERN = /^\d{4,6}$/;

export function pinProblem(pin: string): string | null {
  if (!PIN_PATTERN.test(pin)) return "Use a PIN of 4 to 6 digits.";
  return null;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new Error("Secure random is unavailable.");
  cryptoApi.getRandomValues(bytes);
  return bytes;
}

export function hashPin(pin: string, saltHex: string, iterations: number): string {
  return bytesToHex(pbkdf2Sha256(pin, hexToBytes(saltHex), iterations, PIN_BYTES));
}

export function createPinRecord(accountId: string, pin: string, confirm: string, now = new Date(), iterations = PIN_ITERATIONS): PinRecord {
  if (!accountId || accountId === "guest" || accountId === "local") throw new Error("Sign in before setting a PIN.");
  const problem = pinProblem(pin);
  if (problem) throw new Error(problem);
  if (pin !== confirm) throw new Error("Those PINs do not match.");
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2000000) throw new Error("PIN iterations are invalid.");
  const pinSalt = bytesToHex(randomBytes(16));
  return {
    accountId,
    pinHash: hashPin(pin, pinSalt, iterations),
    pinSalt,
    pinIterations: iterations,
    updatedAt: now.toISOString(),
    synced: false,
  };
}

export function pinMatches(record: PinRecord, pin: string): boolean {
  if (pinProblem(pin) || record.pinIterations < 1000) return false;
  try {
    return hashesMatch(hashPin(pin, record.pinSalt, record.pinIterations), record.pinHash);
  } catch {
    return false;
  }
}

export function pinGate(accountId: string | null, record: PinRecord | null, unlocked: boolean): PinGateState {
  if (!accountId) return "signed_out";
  if (!record || record.accountId !== accountId) return "setup";
  return unlocked ? "unlocked" : "locked";
}

export type ResetDecision = { ok: true } | { ok: false; reason: "signed_out" | "account_mismatch" | "password" };

export function resetPinAllowed(input: {
  accountId: string | null;
  signedInAccountId: string | null;
  passwordAccepted: boolean;
}): ResetDecision {
  if (!input.signedInAccountId || !input.accountId) return { ok: false, reason: "signed_out" };
  if (input.accountId !== input.signedInAccountId) return { ok: false, reason: "account_mismatch" };
  if (!input.passwordAccepted) return { ok: false, reason: "password" };
  return { ok: true };
}

export function parsePinRecord(value: unknown, accountId: string): PinRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<PinRecord>;
  if (raw.accountId !== accountId) return null;
  if (typeof raw.pinHash !== "string" || !/^[0-9a-f]{64}$/.test(raw.pinHash)) return null;
  if (typeof raw.pinSalt !== "string" || !/^[0-9a-f]{32}$/.test(raw.pinSalt)) return null;
  if (!Number.isInteger(raw.pinIterations) || (raw.pinIterations as number) < 1000 || (raw.pinIterations as number) > 2000000) return null;
  if (typeof raw.updatedAt !== "string" || Number.isNaN(Date.parse(raw.updatedAt))) return null;
  return {
    accountId,
    pinHash: raw.pinHash,
    pinSalt: raw.pinSalt,
    pinIterations: raw.pinIterations as number,
    updatedAt: new Date(raw.updatedAt).toISOString(),
    synced: raw.synced === true,
  };
}

export type RemotePinView =
  | { status: "unavailable" }
  | { status: "missing" }
  | { status: "present"; record: PinRecord };

export function reconcilePin(local: PinRecord | null, remote: RemotePinView): { record: PinRecord | null; upload: boolean } {
  if (remote.status === "unavailable") return { record: local, upload: false };
  if (remote.status === "missing") {
    if (local?.synced) return { record: null, upload: false };
    return { record: local, upload: !!local };
  }
  if (local && Date.parse(local.updatedAt) > Date.parse(remote.record.updatedAt)) {
    return { record: local, upload: true };
  }
  return { record: { ...remote.record, synced: true }, upload: false };
}
