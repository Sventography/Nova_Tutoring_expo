import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "@nova/refunded-purchase-alerts.v1";
const MAX_IDS = 40;

function storageKey(userId: string) {
  return `${KEY}:${userId}`;
}

export function mergeRevokedPurchaseAlerts(
  current: Set<string>,
  loaded: Iterable<string>
): Set<string> {
  const merged = new Set(current);
  for (const id of loaded) {
    if (typeof id === "string" && id.trim()) merged.add(id.trim());
  }
  return new Set(Array.from(merged).slice(-MAX_IDS));
}

export async function loadRevokedPurchaseAlerts(userId: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    const ids = Array.isArray(parsed)
      ? parsed.filter((id) => typeof id === "string" && id.trim()).slice(-MAX_IDS)
      : [];
    return new Set(ids);
  } catch {
    return new Set();
  }
}

export async function rememberRevokedPurchaseAlert(
  userId: string,
  transactionId: string,
  current: Set<string>
) {
  const id = String(transactionId || "").trim();
  if (!userId || !id) return;
  current.add(id);
  const ids = Array.from(current).slice(-MAX_IDS);
  current.clear();
  ids.forEach((saved) => current.add(saved));
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(ids));
}
