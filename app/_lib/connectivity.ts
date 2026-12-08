type Listener = (online: boolean) => void;

let online = true;
const listeners = new Set<Listener>();

export function isOnline(): boolean {
  return online;
}

function emit(next: boolean) {
  if (online === next) return;
  online = next;
  for (const listener of [...listeners]) {
    try { listener(next); } catch { /* A listener cannot block reconnect. */ }
  }
}

export function noteTransportSuccess(): void {
  emit(true);
}

export function noteTransportFailure(): void {
  emit(false);
}

export function subscribeConnectivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function whenBackOnline(task: () => void): () => void {
  return subscribeConnectivity(next => { if (next) task(); });
}

/** Browser online/offline. Native builds learn from request results and foreground retries. */
export function installBrowserConnectivity(): () => void {
  const target = globalThis as typeof globalThis & {
    addEventListener?: (type: string, listener: () => void) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
    navigator?: { onLine?: boolean };
  };
  if (typeof target.addEventListener !== "function") return () => {};
  const on = () => noteTransportSuccess();
  const off = () => noteTransportFailure();
  target.addEventListener("online", on);
  target.addEventListener("offline", off);
  if (target.navigator?.onLine === false) emit(false);
  return () => {
    target.removeEventListener?.("online", on);
    target.removeEventListener?.("offline", off);
  };
}
