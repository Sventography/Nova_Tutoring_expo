// Kid-friendly copy when some or all of a coin credit pays refund debt.
export function coinCreditNote(net: number, debtPaid: number): string | null {
  const added = Number.isFinite(net) ? Math.max(0, Math.floor(net)) : 0;
  const paid = Number.isFinite(debtPaid) ? Math.max(0, Math.floor(debtPaid)) : 0;
  if (paid <= 0) return null;
  if (added <= 0) {
    return `${paid.toLocaleString()} coins went toward a refunded purchase.`;
  }
  return `${added.toLocaleString()} coins were added. ${paid.toLocaleString()} coins went toward a refunded purchase.`;
}
