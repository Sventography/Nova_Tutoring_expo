import AsyncStorage from "@react-native-async-storage/async-storage";

export const INSTALL_KEY = "@nova/install-id/v1";

let memoryInstallId: string | null = null;

function randomId(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validId(value: string | null | undefined): value is string {
  return Boolean(value && /^[A-Za-z0-9._:-]{16,160}$/.test(value));
}

export async function readInstallId(): Promise<string> {
  if (validId(memoryInstallId)) return memoryInstallId;
  try {
    const existing = await AsyncStorage.getItem(INSTALL_KEY);
    if (validId(existing)) {
      memoryInstallId = existing;
      return existing;
    }
    const next = randomId();
    await AsyncStorage.setItem(INSTALL_KEY, next);
    memoryInstallId = next;
    return next;
  } catch {
    const next = randomId();
    memoryInstallId = next;
    return next;
  }
}
