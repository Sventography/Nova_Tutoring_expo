/** Night Studio institutional pricing. All money is integer cents. */

export const MIN_STUDENT_SEATS = 10;
export const MAX_STUDENT_SEATS = 100_000;
export const MAX_TEACHER_ADMIN_SEATS = 100_000;
export const MAX_PRINT_QTY = 100_000;
export const BASE_SEAT_RATE_CENTS = 1800;
export const SMALL_PRINT_NOTE =
  "Small print orders (1–9 units) are estimated at the 10–49 unit rate and confirmed on quote.";
export const SHIPPING_LABEL = "Pass-through: actual carrier cost, quoted separately";
export const MINIMUM_SEATS_MESSAGE = "Institutional licensing starts at 10 student seats.";

export type PrintItemId = "softcover" | "hardcover" | "kits";
export type SeatTierId = "10-49" | "50-99" | "100-249" | "250+";
export type PrintTierId = "1-9" | "10-49" | "50-99" | "100+";

export type SeatTier = {
  id: SeatTierId;
  label: string;
  segment: string;
  minSeats: number;
  maxSeats: number | null;
  unitCents: number;
  discountLabel: string;
  featured?: boolean;
};

export type PrintCatalogItem = {
  id: PrintItemId;
  name: string;
  format: string;
  unitNoun: string;
  rates: { small: number; mid: number; bulk: number };
};

export const SEAT_TIERS: SeatTier[] = [
  {
    id: "10-49",
    label: "10–49 Seats",
    segment: "Studio / Tutoring Center",
    minSeats: 10,
    maxSeats: 49,
    unitCents: 1800,
    discountLabel: "Baseline Rate (0% off)",
  },
  {
    id: "50-99",
    label: "50–99 Seats",
    segment: "Academy / Department",
    minSeats: 50,
    maxSeats: 99,
    unitCents: 1500,
    discountLabel: "Save 17% vs. Base",
  },
  {
    id: "100-249",
    label: "100–249 Seats",
    segment: "Full School",
    minSeats: 100,
    maxSeats: 249,
    unitCents: 1200,
    discountLabel: "Save 33% vs. Base",
    featured: true,
  },
  {
    id: "250+",
    label: "250+ Seats",
    segment: "District / University",
    minSeats: 250,
    maxSeats: null,
    unitCents: 1000,
    discountLabel: "Save 44% vs. Base",
  },
];

export const PRINT_CATALOG: PrintCatalogItem[] = [
  {
    id: "softcover",
    name: "Softcover Workbooks",
    format: "Bound softcover workbook & structured practice exercises",
    unitNoun: "unit",
    rates: { small: 1400, mid: 1200, bulk: 1000 },
  },
  {
    id: "hardcover",
    name: "Hardcover Full-Color Booklets",
    format: "Full-color hardcover course manual & lyric booklet",
    unitNoun: "unit",
    rates: { small: 3200, mid: 2800, bulk: 2400 },
  },
  {
    id: "kits",
    name: "Student Merch / Reference Kits",
    format: "Stickers, guitar picks, and laminated reference cards",
    unitNoun: "kit",
    rates: { small: 2200, mid: 1900, bulk: 1600 },
  },
];

export type QuoteInput = {
  studentSeats: unknown;
  teacherAdminSeats?: unknown;
  print?: {
    softcover?: unknown;
    hardcover?: unknown;
    kits?: unknown;
  };
};

export type QuoteError = {
  ok: false;
  error: string;
  message: string;
  field?: string;
};

export type PrintQuoteLine = {
  item: PrintItemId;
  name: string;
  qty: number;
  unitCents: number;
  tier: PrintTierId;
  totalCents: number;
  confirmedOnQuote: boolean;
};

export type QuoteSuccess = {
  ok: true;
  currency: "USD";
  line1: {
    label: string;
    seats: number;
    unitCents: number;
    tier: SeatTierId;
    discountLabel: string;
    totalCents: number;
  };
  teacherAdmin: { count: number; totalCents: 0 };
  line2: PrintQuoteLine[];
  shipping: { mode: "pass_through"; cents: null; label: string };
  estimatedTotalCents: number;
  excludes: ["shipping", "tax"];
  savingsVsBaseCents: number;
};

export type QuoteResult = QuoteSuccess | QuoteError;

export function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function parseIntegerInput(raw: string): number | null {
  const trimmed = String(raw ?? "").trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

export function formatUsdFromCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100);
  const remainder = String(absolute % 100).padStart(2, "0");
  return `${sign}$${dollars.toLocaleString("en-US")}.${remainder}`;
}

export function formatUsdWholeFromCents(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString("en-US")}`;
}

export function seatTierFor(studentSeats: number): SeatTier {
  if (studentSeats >= 250) return SEAT_TIERS[3];
  if (studentSeats >= 100) return SEAT_TIERS[2];
  if (studentSeats >= 50) return SEAT_TIERS[1];
  return SEAT_TIERS[0];
}

export function seatRateCents(studentSeats: number): number {
  return seatTierFor(studentSeats).unitCents;
}

export function printTierFor(qty: number): PrintTierId {
  if (qty >= 100) return "100+";
  if (qty >= 50) return "50-99";
  if (qty >= 10) return "10-49";
  return "1-9";
}

export function printRateCents(item: PrintItemId, qty: number): number {
  const catalog = PRINT_CATALOG.find((entry) => entry.id === item);
  if (!catalog) throw new Error("Unknown print item");
  // 1–9 units use the 10–49 rate. Each item is tiered by its own quantity.
  if (qty >= 100) return catalog.rates.bulk;
  if (qty >= 50) return catalog.rates.mid;
  return catalog.rates.small;
}

function readCount(
  value: unknown,
  field: string,
  min: number,
  max: number,
  missingDefault?: number,
): { ok: true; value: number } | QuoteError {
  if (value === undefined || value === null || value === "") {
    if (missingDefault !== undefined) return { ok: true, value: missingDefault };
    return { ok: false, error: "invalid_integer", message: `${field} must be an integer.`, field };
  }
  if (!isInteger(value)) {
    return { ok: false, error: "invalid_integer", message: `${field} must be an integer.`, field };
  }
  if (value < min || value > max) {
    return {
      ok: false,
      error: "out_of_range",
      message: `${field} must be between ${min} and ${max}.`,
      field,
    };
  }
  return { ok: true, value };
}

export function computeQuote(input: QuoteInput): QuoteResult {
  if (!isInteger(input.studentSeats)) {
    return {
      ok: false,
      error: "invalid_integer",
      message: "Student seats must be an integer.",
      field: "studentSeats",
    };
  }
  if (input.studentSeats < MIN_STUDENT_SEATS) {
    return {
      ok: false,
      error: "minimum_seats",
      message: MINIMUM_SEATS_MESSAGE,
      field: "studentSeats",
    };
  }
  if (input.studentSeats > MAX_STUDENT_SEATS) {
    return {
      ok: false,
      error: "out_of_range",
      message: `Student seats must be between ${MIN_STUDENT_SEATS} and ${MAX_STUDENT_SEATS}.`,
      field: "studentSeats",
    };
  }

  const teachers = readCount(
    input.teacherAdminSeats,
    "teacherAdminSeats",
    0,
    MAX_TEACHER_ADMIN_SEATS,
    0,
  );
  if (teachers.ok !== true) return teachers;

  const print = input.print ?? {};
  const line2: PrintQuoteLine[] = [];
  for (const item of PRINT_CATALOG) {
    const qtyResult = readCount(print[item.id], item.id, 0, MAX_PRINT_QTY, 0);
    if (qtyResult.ok !== true) return qtyResult;
    if (qtyResult.value === 0) continue;
    const unitCents = printRateCents(item.id, qtyResult.value);
    line2.push({
      item: item.id,
      name: item.name,
      qty: qtyResult.value,
      unitCents,
      tier: printTierFor(qtyResult.value),
      totalCents: qtyResult.value * unitCents,
      confirmedOnQuote: qtyResult.value >= 1 && qtyResult.value <= 9,
    });
  }

  const tier = seatTierFor(input.studentSeats);
  const line1Cents = input.studentSeats * tier.unitCents;
  const line2Cents = line2.reduce((sum, line) => sum + line.totalCents, 0);

  return {
    ok: true,
    currency: "USD",
    line1: {
      label: "Per-seat annual software license",
      seats: input.studentSeats,
      unitCents: tier.unitCents,
      tier: tier.id,
      discountLabel: tier.discountLabel,
      totalCents: line1Cents,
    },
    teacherAdmin: { count: teachers.value, totalCents: 0 },
    line2,
    shipping: { mode: "pass_through", cents: null, label: SHIPPING_LABEL },
    estimatedTotalCents: line1Cents + line2Cents,
    excludes: ["shipping", "tax"],
    savingsVsBaseCents: input.studentSeats * BASE_SEAT_RATE_CENTS - line1Cents,
  };
}
