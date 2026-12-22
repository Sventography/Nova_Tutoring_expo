import AsyncStorage from "@react-native-async-storage/async-storage";

export function tourStorageKey(owner: string | null): string {
  return "@nova/night-studio/tour/v1/" + (owner ? "account/" + encodeURIComponent(owner) : "guest");
}

export async function hasCompletedTour(owner: string | null): Promise<boolean> {
  return (await AsyncStorage.getItem(tourStorageKey(owner))) === "done";
}

export async function markTourComplete(owner: string | null): Promise<void> {
  await AsyncStorage.setItem(tourStorageKey(owner), "done");
}
