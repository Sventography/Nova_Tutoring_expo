export async function purchasePackage(_id: string) {
  return { ok: false, error: "This purchase path is unavailable. Open the current Nova Shop." };
}

export async function createCheckoutSession(_id: string) {
  return { checkoutUrl: undefined };
}

export default { purchasePackage, createCheckoutSession };
