/**
 * Phone models offered for the Phone Case. This list is the models
 * Printful's Tough Case (matte) actually sells: iPhone product 601 and
 * Samsung product 686. The server reads these names from this file
 * before checkout. Labels match Printful's catalog size strings.
 *
 * Checked against the public catalog on 2026-12-12. Printful has no
 * Google Pixel case, and no iPhone 16e, iPhone 17e, or iPhone Duo.
 * "iPhone Air" is catalogued as "iPhone 17 Air". Samsung "Plus" models
 * use the word Plus, not a plus sign.
 */
export const PHONE_MODELS: { brand: string; models: string[] }[] = [
  {
    brand: "iPhone",
    models: [
      "iPhone 12",
      "iPhone 12 mini",
      "iPhone 12 Pro",
      "iPhone 12 Pro Max",
      "iPhone 13",
      "iPhone 13 mini",
      "iPhone 13 Pro",
      "iPhone 13 Pro Max",
      "iPhone 14",
      "iPhone 14 Plus",
      "iPhone 14 Pro",
      "iPhone 14 Pro Max",
      "iPhone 15",
      "iPhone 15 Plus",
      "iPhone 15 Pro",
      "iPhone 15 Pro Max",
      "iPhone 16",
      "iPhone 16 Plus",
      "iPhone 16 Pro",
      "iPhone 16 Pro Max",
      "iPhone 17",
      "iPhone 17 Air",
      "iPhone 17 Pro",
      "iPhone 17 Pro Max",
      "iPhone 18 Pro",
      "iPhone 18 Pro Max",
    ],
  },
  {
    brand: "Samsung",
    models: [
      "Samsung Galaxy S22",
      "Samsung Galaxy S22 Plus",
      "Samsung Galaxy S22 Ultra",
      "Samsung Galaxy S23",
      "Samsung Galaxy S23 Plus",
      "Samsung Galaxy S23 Ultra",
      "Samsung Galaxy S24",
      "Samsung Galaxy S24 Plus",
      "Samsung Galaxy S24 Ultra",
      "Samsung Galaxy S25",
      "Samsung Galaxy S25 Plus",
      "Samsung Galaxy S25 Ultra",
      "Samsung Galaxy S26",
      "Samsung Galaxy S26 Plus",
      "Samsung Galaxy S26 Ultra",
    ],
  },
];

const PHONE_MODEL_SET = new Set(PHONE_MODELS.flatMap((group) => group.models));

export function isPhoneModel(value: string | null | undefined): boolean {
  return typeof value === "string" && PHONE_MODEL_SET.has(value);
}
