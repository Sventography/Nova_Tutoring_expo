// Account cleanup needs this key without loading journeys or adventures.
// Keep it identical to journeyKey in journeyModel.ts.
export function journeyKey(owner: string | null): string {
  return "@nova/discover/journey.v1/" + (owner === null ? "guest" : "account/" + encodeURIComponent(owner));
}
