// Historical digital products have no compatible receipt-fulfillment path.
// The current iOS subscription flow uses aiSubscriptionIap.
export const PRODUCT_IDS = [];
export async function isIAPAvailable() { return false; }
export async function connectIAP() { return false; }
export async function disconnectIAP() {}
export async function getProducts() { return []; }
export async function purchaseProduct(_productId: string) { return false; }
export async function listenForPurchases(_handlers: unknown) { return null; }
