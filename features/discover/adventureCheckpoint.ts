import AsyncStorage from "@react-native-async-storage/async-storage";
import { ADVENTURES, advanceAdventure, choosePath, startAdventure, type Adventure, type AdventureRun } from "../../app/_lib/adventureModel";
import { withStorageLock } from "../storage/withStorageLock";

export const adventureKey = (owner: string | null, id: string) =>
  "@nova/adventure/v1/" + (owner ? "account/" + encodeURIComponent(owner) : "guest") + "/" + id;

export function decodeAdventure(adventure: Adventure, raw: string | null) {
  let run = startAdventure(adventure);
  if (!raw) return { run, selected: null };
  const saved = JSON.parse(raw);
  if (!Array.isArray(saved.steps) || saved.steps.length > Object.keys(adventure.scenes).length) throw Error("Invalid checkpoint");
  for (const step of saved.steps) {
    if (step?.sceneId !== run.sceneId || !Number.isInteger(step.choiceIndex) ||
      !choosePath(adventure, run.sceneId, step.choiceIndex)) throw Error("Invalid path");
    run = advanceAdventure(adventure, run, step.choiceIndex);
  }
  const selected: number | null = saved.selected;
  if (selected !== null && (!Number.isInteger(selected) || !choosePath(adventure, run.sceneId, selected))) throw Error("Invalid choice");
  return { run, selected };
}

export function readAdventure(adventure: Adventure, key: string) {
  return withStorageLock(key, async () => decodeAdventure(adventure, await AsyncStorage.getItem(key)));
}

export function saveAdventure(key: string, run: AdventureRun, selected: number | null) {
  return withStorageLock(key, () => AsyncStorage.setItem(key, JSON.stringify({ steps: run.steps, selected })));
}

export function clearAdventureOwner(owner: string) {
  return Promise.all(ADVENTURES.map(({ id }) => {
    const key = adventureKey(owner, id);
    return withStorageLock(key, () => AsyncStorage.removeItem(key));
  }));
}
