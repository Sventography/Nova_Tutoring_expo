import AsyncStorage from "@react-native-async-storage/async-storage";

export const INSTALL_KEY = "@nova/install-id/v1";

function randomId(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function readInstallId(): Promise<string> {
  const existing = await AsyncStorage.getItem(INSTALL_KEY);
  if (existing && /^[a-f0-9]{16,64}$/i.test(existing)) return existing;
  const next = randomId();
  await AsyncStorage.setItem(INSTALL_KEY, next);
  return next;
}
