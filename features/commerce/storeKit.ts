// Route discovery and ordinary learning must work without a native store module.
export function getStoreKit(): typeof import("expo-iap") {
  return require("expo-iap");
}

// StoreKit has one process-wide connection. A screen can leave while its first
// connection is pending, or another screen can be handling a purchase.
let users = 0;
let opening: Promise<boolean> | undefined;
let closing: Promise<void> = Promise.resolve();

export function createStoreSession(
  listen: (store: ReturnType<typeof getStoreKit>) => void,
  removeListeners: () => void,
) {
  let disposed = false;
  let acquired = false;
  let attempt: Promise<boolean> | undefined;

  function release() {
    removeListeners();
    if (!acquired) return;
    acquired = false;
    if (--users > 0) return;
    const lastOpen = opening;
    opening = undefined;
    if (lastOpen) {
      closing = lastOpen.then(async connected => {
        if (connected) await getStoreKit().endConnection();
      }).catch(() => {});
    }
  }

  async function connect() {
    try {
      await closing;
      if (disposed) return false;
      const store = getStoreKit();
      listen(store);
      users++;
      acquired = true;
      opening ??= Promise.resolve().then(() => store.initConnection())
        .then(result => result !== false, () => false);
      if (await opening) return !disposed;
    } catch {
      // An unsupported native runtime may throw while registering a listener.
    }
    release();
    return false;
  }

  return {
    async open() {
      if (disposed) return false;
      attempt ??= connect();
      const ok = await attempt;
      if (!ok) attempt = undefined;
      return ok;
    },
    dispose() {
      disposed = true;
      release();
    },
  };
}
