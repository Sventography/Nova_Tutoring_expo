import React, { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";
import type { LabStore } from "./labStore";

export const LabContext = createContext<LabStore | null>(null);

export function useField<T>(name: string, initial: T | (() => T)): [T, React.Dispatch<React.SetStateAction<T>>] {
  const db = useContext(LabContext);
  if (!db) throw Error("Studio data has not loaded.");
  const [fallback] = useState<T>(initial);
  const get = useCallback(() => {
    const value = db.read(name);
    return value === undefined ? fallback : value as T;
  }, [db, name, fallback]);
  const current = useSyncExternalStore(db.subscribe, get, get);
  const update = useCallback((next: React.SetStateAction<T>) => {
    db.put(name, typeof next === "function" ? (next as (current: T) => T)(get()) : next);
  }, [db, name, get]);
  return [current, update];
}
