// Account cleanup needs this key without loading the Night Studio catalog.
// Keep it identical to studioKey in progress.ts.
export const studioKey = (owner: string | null) =>
  "@nova/night-studio/v2/" + (owner ? "account/" + encodeURIComponent(owner) : "guest");
