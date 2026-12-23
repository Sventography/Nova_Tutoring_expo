import {
  computeQuote,
  parseIntegerInput,
  type PrintItemId,
  type QuoteSuccess,
} from "./b2bPricing";

export const B2B_CONTACT_EMAIL = "contact.novatutoring@gmail.com";
export const QUOTE_REQUEST_PATH = "/api/b2b/quote-request";
export const PRODUCTION_BACKEND = "https://nove-tutoring-backend.onrender.com";

export const ORGANIZATION_TYPES = [
  "School / District / University",
  "Tutoring Center",
  "Music Studio",
  "Art Studio",
  "Business / Team",
  "Other",
] as const;

export const BILLING_METHODS = ["Direct Invoice", "ACH", "Purchase Order (PO)"] as const;
export const BILLING_METHOD_VALUES = {
  "Direct Invoice": "invoice",
  ACH: "ach",
  "Purchase Order (PO)": "po",
} as const;
export const REQUEST_TYPES = ["quote", "purchase"] as const;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];
export type BillingMethod = (typeof BILLING_METHODS)[number];
export type BillingMethodValue = (typeof BILLING_METHOD_VALUES)[BillingMethod];
export type RequestType = (typeof REQUEST_TYPES)[number];

export type ShippingAddress = {
  line1: string;
  line2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
};

export type QuoteFormValues = {
  organizationName: string;
  organizationType: string;
  studentSeats: string;
  teacherAdminSeats: string;
  softcover: string;
  hardcover: string;
  kits: string;
  billingMethod: string;
  poNumber: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  shipping: ShippingAddress;
  notes: string;
  requestType: string;
  consent: boolean;
  website: string;
  src: string;
};

export type QuoteFormErrors = Partial<Record<keyof QuoteFormValues | keyof ShippingAddress | "form", string>>;

export type QuoteRequestPayload = {
  organizationName: string;
  organizationType: OrganizationType;
  studentSeats: number;
  teacherAdminSeats: number;
  print: { softcover: number; hardcover: number; kits: number };
  billingMethod: BillingMethodValue;
  poNumber: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  shippingAddress: ShippingAddress | null;
  notes: string;
  requestType: RequestType;
  consent: true;
  website: string;
  src: string;
};

export type SubmitQuoteResult =
  | { ok: true; requestId: string; status: string; quote?: QuoteSuccess }
  | { ok: false; message: string; field?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyShipping(): ShippingAddress {
  return { line1: "", line2: "", city: "", state: "", zip: "", country: "United States" };
}

export function getB2BBackendBase(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): string {
  const raw = String(env.EXPO_PUBLIC_BACKEND_URL || env.EXPO_PUBLIC_API_BASE || PRODUCTION_BACKEND)
    .trim()
    .replace(/\/+$/, "");
  const url = new URL(raw);
  const loopback =
    url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (!loopback && url.protocol !== "https:") ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== "" && url.pathname !== "/")
  ) {
    throw new Error("Invalid backend URL");
  }
  return url.origin;
}

function requiredText(value: string, min: number, max: number): boolean {
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max;
}

export function validateQuoteForm(values: QuoteFormValues): {
  ok: true;
  payload: QuoteRequestPayload;
  quote: QuoteSuccess;
} | { ok: false; errors: QuoteFormErrors } {
  const errors: QuoteFormErrors = {};

  if (!requiredText(values.organizationName, 2, 200)) {
    errors.organizationName = "Enter the organization name (2–200 characters).";
  }
  if (!ORGANIZATION_TYPES.includes(values.organizationType as OrganizationType)) {
    errors.organizationType = "Choose an organization type.";
  }

  const studentSeats = parseIntegerInput(values.studentSeats);
  const teacherAdminSeats = parseIntegerInput(values.teacherAdminSeats === "" ? "0" : values.teacherAdminSeats);
  const print = {
    softcover: parseIntegerInput(values.softcover === "" ? "0" : values.softcover),
    hardcover: parseIntegerInput(values.hardcover === "" ? "0" : values.hardcover),
    kits: parseIntegerInput(values.kits === "" ? "0" : values.kits),
  };

  const quote = computeQuote({
    studentSeats: studentSeats ?? Number.NaN,
    teacherAdminSeats: teacherAdminSeats ?? Number.NaN,
    print: {
      softcover: print.softcover ?? Number.NaN,
      hardcover: print.hardcover ?? Number.NaN,
      kits: print.kits ?? Number.NaN,
    },
  });
  if (quote.ok !== true) {
    if (quote.field === "studentSeats") errors.studentSeats = quote.message;
    else if (quote.field === "teacherAdminSeats") errors.teacherAdminSeats = quote.message;
    else if (quote.field) errors[quote.field as PrintItemId] = quote.message;
    else errors.form = quote.message;
  }

  if (!BILLING_METHODS.includes(values.billingMethod as BillingMethod)) {
    errors.billingMethod = "Choose Direct Invoice, ACH, or Purchase Order (PO).";
  }
  if (values.billingMethod === "Purchase Order (PO)" && values.poNumber.trim().length > 64) {
    errors.poNumber = "PO number must be 64 characters or fewer.";
  }
  if (values.billingMethod === "Purchase Order (PO)" && !values.poNumber.trim()) {
    errors.poNumber = "Enter the purchase order number.";
  }
  if (!requiredText(values.contactName, 2, 120)) {
    errors.contactName = "Enter the contact name (2–120 characters).";
  }
  if (!EMAIL_RE.test(values.contactEmail.trim()) || values.contactEmail.trim().length > 200) {
    errors.contactEmail = "Enter a valid work email.";
  }
  if (values.contactPhone.trim().length > 32) {
    errors.contactPhone = "Phone must be 32 characters or fewer.";
  }
  if (values.notes.trim().length > 2000) {
    errors.notes = "Notes must be 2,000 characters or fewer.";
  }
  if (!REQUEST_TYPES.includes(values.requestType as RequestType)) {
    errors.requestType = "Choose Request a Quote or Request Invoice / PO Processing.";
  }
  if (!values.consent) {
    errors.consent = "Confirm that you are authorized to request pricing for this organization.";
  }
  if (values.website.trim()) {
    errors.form = "Unable to submit this request.";
  }

  const printQty =
    (print.softcover ?? 0) + (print.hardcover ?? 0) + (print.kits ?? 0);
  if (printQty > 0) {
    if (!requiredText(values.shipping.line1, 2, 200)) errors.line1 = "Shipping address is required for print orders.";
    if (!requiredText(values.shipping.city, 2, 100)) errors.city = "Enter the shipping city.";
    if (!requiredText(values.shipping.state, 2, 100)) errors.state = "Enter the shipping state or region.";
    if (!requiredText(values.shipping.zip, 2, 20)) errors.zip = "Enter the shipping ZIP or postal code.";
    if (!requiredText(values.shipping.country, 2, 100)) errors.country = "Enter the shipping country.";
  }

  if (Object.keys(errors).length > 0 || quote.ok !== true || studentSeats === null || teacherAdminSeats === null) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    quote,
    payload: {
      organizationName: values.organizationName.trim(),
      organizationType: values.organizationType as OrganizationType,
      studentSeats,
      teacherAdminSeats,
      print: {
        softcover: print.softcover ?? 0,
        hardcover: print.hardcover ?? 0,
        kits: print.kits ?? 0,
      },
      billingMethod: BILLING_METHOD_VALUES[values.billingMethod as BillingMethod],
      poNumber: values.poNumber.trim(),
      contactName: values.contactName.trim(),
      contactEmail: values.contactEmail.trim(),
      contactPhone: values.contactPhone.trim(),
      shippingAddress: printQty > 0
        ? {
            line1: values.shipping.line1.trim(),
            line2: values.shipping.line2.trim(),
            city: values.shipping.city.trim(),
            state: values.shipping.state.trim(),
            zip: values.shipping.zip.trim(),
            country: values.shipping.country.trim(),
          }
        : null,
      notes: values.notes.trim(),
      requestType: values.requestType as RequestType,
      consent: true,
      website: "",
      src: values.src.trim().slice(0, 80),
    },
  };
}

export async function submitQuoteRequest(
  payload: QuoteRequestPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<SubmitQuoteResult> {
  let base: string;
  try {
    base = getB2BBackendBase();
  } catch {
    return {
      ok: false,
      message: `Quote requests are unavailable right now. Email ${B2B_CONTACT_EMAIL}.`,
    };
  }

  if (base.includes("nova-backend-disabled.invalid")) {
    return {
      ok: false,
      message: `Quote requests are unavailable in this preview. Email ${B2B_CONTACT_EMAIL}.`,
    };
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), 20000) : null;
  try {
    const response = await fetchImpl(`${base}${QUOTE_REQUEST_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: controller?.signal,
    });
    const text = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }

    if (response.status === 201 || response.ok) {
      const requestId = typeof data.requestId === "string" ? data.requestId : "";
      return {
        ok: true,
        requestId: requestId || "received",
        status: typeof data.status === "string" ? data.status : "received",
        quote: data.quote as QuoteSuccess | undefined,
      };
    }
    if (response.status === 429) {
      return { ok: false, message: "Too many quote requests. Please wait a few minutes and try again." };
    }
    const message =
      (typeof data.message === "string" && data.message) ||
      (typeof data.error === "string" && data.error) ||
      `We couldn't submit your quote request. Email ${B2B_CONTACT_EMAIL}.`;
    return {
      ok: false,
      message,
      field: typeof data.field === "string" ? data.field : undefined,
    };
  } catch {
    return {
      ok: false,
      message: `We couldn't submit your quote request. Email ${B2B_CONTACT_EMAIL}.`,
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
