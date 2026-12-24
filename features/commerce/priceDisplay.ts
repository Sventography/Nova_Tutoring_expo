/** Only real, positive USD prices can label an enabled purchase action. */
export function hasUsdPrice(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return false;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && cents > 0 && Math.abs(value * 100 - cents) < 0.000001;
}

export function formatUsdPrice(value: unknown): string {
  return hasUsdPrice(value) ? `$${value.toFixed(2)}` : "Price unavailable";
}
