// Account cleanup needs this key without loading garden preferences.
// Keep it identical to profileKey in preferences.ts.
export function profileKey(owner: string | null) {
  return "@nova/island-garden/v1/" + (owner === null ? "guest" : "account/" + encodeURIComponent(owner));
}
