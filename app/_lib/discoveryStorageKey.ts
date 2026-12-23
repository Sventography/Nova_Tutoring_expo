// Account cleanup needs this key without loading the Discover catalog.
// Keep it identical to discoveryStorageKey in discoveryModel.ts.
export function discoveryStorageKey(owner: string | null) {
  return "@nova/discover/interests.v1/" + (owner === null ? "guest" : "account/" + encodeURIComponent(owner));
}
