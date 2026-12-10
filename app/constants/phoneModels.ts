/**
 * Phone models offered for the Phone Case. Trim this list to the
 * print-on-demand vendor's supported models. The server reads these
 * names from this file before checkout.
 *
 * Current as of December 2026: iPhone 12 through iPhone 18 Pro,
 * Galaxy S22 through S26, and Pixel 7 through Pixel 11.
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
      "iPhone 16e",
      "iPhone 17",
      "iPhone 17e",
      "iPhone Air",
      "iPhone 17 Pro",
      "iPhone 17 Pro Max",
      "iPhone 18 Pro",
      "iPhone 18 Pro Max",
      "iPhone Duo",
    ],
  },
  {
    brand: "Samsung",
    models: [
      "Samsung Galaxy S22",
      "Samsung Galaxy S22+",
      "Samsung Galaxy S22 Ultra",
      "Samsung Galaxy S23",
      "Samsung Galaxy S23+",
      "Samsung Galaxy S23 Ultra",
      "Samsung Galaxy S24",
      "Samsung Galaxy S24+",
      "Samsung Galaxy S24 Ultra",
      "Samsung Galaxy S25",
      "Samsung Galaxy S25+",
      "Samsung Galaxy S25 Ultra",
      "Samsung Galaxy S26",
      "Samsung Galaxy S26+",
      "Samsung Galaxy S26 Ultra",
    ],
  },
  {
    brand: "Google",
    models: [
      "Google Pixel 7",
      "Google Pixel 7 Pro",
      "Google Pixel 7a",
      "Google Pixel 8",
      "Google Pixel 8 Pro",
      "Google Pixel 8a",
      "Google Pixel 9",
      "Google Pixel 9 Pro",
      "Google Pixel 9 Pro XL",
      "Google Pixel 9a",
      "Google Pixel 10",
      "Google Pixel 10 Pro",
      "Google Pixel 10 Pro XL",
      "Google Pixel 10a",
      "Google Pixel 11",
      "Google Pixel 11 Pro",
      "Google Pixel 11 Pro XL",
    ],
  },
];

const PHONE_MODEL_SET = new Set(PHONE_MODELS.flatMap((group) => group.models));

export function isPhoneModel(value: string | null | undefined): boolean {
  return typeof value === "string" && PHONE_MODEL_SET.has(value);
}
