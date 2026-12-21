import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  PRINT_CATALOG,
  SEAT_TIERS,
  SHIPPING_LABEL,
  SMALL_PRINT_NOTE,
  computeQuote,
  formatUsdFromCents,
  formatUsdWholeFromCents,
  parseIntegerInput,
  printRateCents,
  seatTierFor,
  type PrintItemId,
} from "./b2bPricing";
import {
  BILLING_METHODS,
  B2B_CONTACT_EMAIL,
  ORGANIZATION_TYPES,
  emptyShipping,
  submitQuoteRequest,
  validateQuoteForm,
  type QuoteFormErrors,
  type QuoteFormValues,
} from "./quoteRequest";

const C = {
  canvas: "#060E21",
  surface: "#0D1D3B",
  surface2: "#13284F",
  input: "#081329",
  border: "rgba(255,255,255,0.11)",
  borderStrong: "rgba(255,255,255,0.20)",
  gold: "#F5C451",
  goldSoft: "#F3C95E",
  goldText: "#060E21",
  text: "#F8FAFC",
  secondary: "#CBD5E1",
  muted: "#94A3B8",
  emerald: "#34D399",
  danger: "#FCA5A5",
};

const FEATURES = [
  {
    title: "Teachers & Admins Free",
    body: "Only student seats are billed. Instructor and administrator seats are included at $0.",
  },
  {
    title: "Night Studio for Every Seat",
    body: "Licensed students get Night Studio lessons, including Guitar neck and Learn to Sing.",
  },
  {
    title: "Direct Invoice, ACH & POs",
    body: "Request an itemized quote and settle by Direct Invoice, ACH, or Purchase Order.",
  },
  {
    title: "Modular Print Companions",
    body: "Add workbooks, hardcover booklets, or student kits as a separate invoice line.",
  },
];

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function Field({
  label,
  required,
  error,
  wide,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.field, wide && styles.fieldWide]}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={styles.req}> *</Text> : null}
      </Text>
      {children}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export default function InstitutionalPricing() {
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{
    seats?: string;
    teachers?: string;
    workbooks?: string;
    softcover?: string;
    booklets?: string;
    hardcover?: string;
    kits?: string;
    src?: string;
  }>();
  const wide = width >= 1024;
  const mid = width >= 640;
  const compact = width < 640;
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<string, number>>({});
  const scrollTo = (key: string) => {
    const y = sectionY.current[key];
    if (typeof y === "number") scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
  };

  const [seats, setSeats] = useState(firstParam(params.seats) || "100");
  const [teachers, setTeachers] = useState(firstParam(params.teachers) || "6");
  const [printQty, setPrintQty] = useState<Record<PrintItemId, string>>({
    softcover: firstParam(params.workbooks) || firstParam(params.softcover) || "100",
    hardcover: firstParam(params.booklets) || firstParam(params.hardcover) || "0",
    kits: firstParam(params.kits) || "0",
  });
  const [printOn, setPrintOn] = useState<Record<PrintItemId, boolean>>({
    softcover: (firstParam(params.workbooks) || firstParam(params.softcover) || "100") !== "0",
    hardcover: Boolean(firstParam(params.booklets) || firstParam(params.hardcover)),
    kits: Boolean(firstParam(params.kits) && firstParam(params.kits) !== "0"),
  });

  const [form, setForm] = useState<QuoteFormValues>(() => ({
    organizationName: "",
    organizationType: ORGANIZATION_TYPES[0],
    studentSeats: firstParam(params.seats) || "100",
    teacherAdminSeats: firstParam(params.teachers) || "6",
    softcover: firstParam(params.workbooks) || firstParam(params.softcover) || "100",
    hardcover: firstParam(params.booklets) || firstParam(params.hardcover) || "0",
    kits: firstParam(params.kits) || "0",
    billingMethod: "Direct Invoice",
    poNumber: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    shipping: emptyShipping(),
    notes: "",
    requestType: "quote",
    consent: false,
    website: "",
    src: firstParam(params.src),
  }));
  const [errors, setErrors] = useState<QuoteFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  const studentSeats = parseIntegerInput(seats);
  const teacherAdminSeats = parseIntegerInput(teachers === "" ? "0" : teachers);
  const quote = useMemo(
    () =>
      computeQuote({
        studentSeats: studentSeats ?? Number.NaN,
        teacherAdminSeats: teacherAdminSeats ?? Number.NaN,
        print: {
          softcover: printOn.softcover ? parseIntegerInput(printQty.softcover || "0") ?? Number.NaN : 0,
          hardcover: printOn.hardcover ? parseIntegerInput(printQty.hardcover || "0") ?? Number.NaN : 0,
          kits: printOn.kits ? parseIntegerInput(printQty.kits || "0") ?? Number.NaN : 0,
        },
      }),
    [studentSeats, teacherAdminSeats, printOn, printQty],
  );

  const hasSmallPrint = quote.ok === true && quote.line2.some((line) => line.confirmedOnQuote);
  const hasPrint = quote.ok === true && quote.line2.length > 0;
  const activeTier = studentSeats && studentSeats >= 10 ? seatTierFor(studentSeats) : null;

  function syncFormQuantities(nextSeats = seats, nextTeachers = teachers, nextPrint = printQty, nextOn = printOn) {
    setForm((current) => ({
      ...current,
      studentSeats: nextSeats,
      teacherAdminSeats: nextTeachers,
      softcover: nextOn.softcover ? nextPrint.softcover : "0",
      hardcover: nextOn.hardcover ? nextPrint.hardcover : "0",
      kits: nextOn.kits ? nextPrint.kits : "0",
    }));
  }

  function applyPreset(count: number) {
    const next = String(count);
    setSeats(next);
    syncFormQuantities(next);
  }

  function updatePrint(id: PrintItemId, value: string) {
    const next = { ...printQty, [id]: value };
    const nextOn = { ...printOn, [id]: value !== "" && value !== "0" ? true : printOn[id] };
    setPrintQty(next);
    setPrintOn(nextOn);
    syncFormQuantities(seats, teachers, next, nextOn);
  }

  function togglePrint(id: PrintItemId) {
    const enabled = !printOn[id];
    const nextOn = { ...printOn, [id]: enabled };
    const nextQty = { ...printQty, [id]: enabled && (!printQty[id] || printQty[id] === "0") ? seats || "10" : printQty[id] };
    setPrintOn(nextOn);
    setPrintQty(nextQty);
    syncFormQuantities(seats, teachers, nextQty, nextOn);
  }

  function matchPrintToSeats() {
    const next = { ...printQty };
    (Object.keys(next) as PrintItemId[]).forEach((id) => {
      if (printOn[id]) next[id] = seats;
    });
    setPrintQty(next);
    syncFormQuantities(seats, teachers, next, printOn);
  }

  async function onSubmit() {
    setSubmitError(null);
    const checked = validateQuoteForm(form);
    if (checked.ok !== true) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    const result = await submitQuoteRequest(checked.payload);
    setSubmitting(false);
    if (result.ok !== true) {
      setSubmitError(result.message);
      return;
    }
    setSuccessId(result.requestId);
  }

  return (
    <ScrollView ref={scrollRef} style={styles.page} contentContainerStyle={styles.pageContent}>
      <View style={styles.header}>
        <View style={[styles.container, styles.headerInner, compact && styles.headerInnerCompact]}>
          <View style={styles.brandRow}>
            <View style={styles.brandBadge}>
              <Text style={styles.brandBadgeText}>N</Text>
            </View>
            <Text style={styles.brandName}>Nova Tutoring</Text>
            <Text style={styles.brandDot}>·</Text>
            <Text style={styles.brandSub}>Night Studio</Text>
          </View>
          {mid ? (
            <View style={styles.navRow}>
              <Pressable onPress={() => scrollTo("pricing")}><Text style={styles.navLink}>Software Tiers</Text></Pressable>
              <Pressable onPress={() => scrollTo("estimator")}><Text style={styles.navLink}>Seat Estimator</Text></Pressable>
              <Pressable onPress={() => scrollTo("materials")}><Text style={styles.navLink}>Print Materials</Text></Pressable>
              <Pressable onPress={() => scrollTo("checkout")}><Text style={styles.navLink}>Quote Request</Text></Pressable>
            </View>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => scrollTo("checkout")} style={styles.goldBtnSm}>
            <Text style={styles.goldBtnText}>Request Quote</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.container, styles.heroWrap]}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>NIGHT STUDIO INSTITUTIONAL LICENSING · SCHOOLS, STUDIOS, TUTORING CENTERS & BUSINESSES</Text>
          <Text style={styles.heroTitle}>
            Bulk Annual Licensing for <Text style={styles.heroGold}>Schools, Studios & Teams</Text>
          </Text>
          <Text style={styles.heroLead}>
            Annual Night Studio licensing for organizations starts at $10–$18 per student seat. Teachers and administrators
            are always free. Billing is by Direct Invoice, ACH, or Purchase Order.
          </Text>
          <View style={styles.pillRow}>
            <View style={[styles.pill, styles.pillEmerald]}>
              <Text style={styles.pillEmeraldText}>Teachers & Admins Always Free ($0)</Text>
            </View>
            <View style={styles.pill}>
              <Text style={styles.pillText}>Direct Invoice · ACH · Purchase Order (PO)</Text>
            </View>
            <View style={styles.pill}>
              <Text style={styles.pillText}>Minimum 10 Student Seats · Annual Term</Text>
            </View>
          </View>
          <Text style={styles.heroMeta}>Optional workbooks, hardcover booklets & student kits available</Text>
        </View>
      </View>

      <View style={[styles.container, styles.section]} nativeID="pricing" onLayout={(event) => { sectionY.current.pricing = event.nativeEvent.layout.y; }}>
        <Text style={styles.kicker}>1  LINE 1 · ANNUAL SOFTWARE LICENSE</Text>
        <Text style={styles.sectionTitle}>Per-Seat Annual Volume Pricing</Text>
        <Text style={styles.sectionSub}>
          Pay only for student seats. Every instructor and administrator seat is included free. Minimum institutional order: 10 student seats.
        </Text>
        <View style={[styles.tierGrid, wide ? styles.tierGridWide : mid ? styles.tierGridMid : null]}>
          {SEAT_TIERS.map((tier) => (
            <View key={tier.id} style={[styles.tierCard, tier.featured && styles.tierCardFeatured, wide && styles.tierCardWide]}>
              {tier.featured ? (
                <View style={styles.featuredBadge}>
                  <Text style={styles.featuredBadgeText}>MOST POPULAR FOR SCHOOLS</Text>
                </View>
              ) : null}
              <Text style={styles.tierSeats}>{tier.label}</Text>
              <Text style={[styles.tierSegment, tier.featured && styles.tierSegmentFeatured]}>{tier.segment}</Text>
              <Text style={[styles.tierPrice, tier.featured && styles.heroGold]}>
                {formatUsdWholeFromCents(tier.unitCents)}
                <Text style={styles.tierUnit}> / student / yr</Text>
              </Text>
              <Text style={styles.tierRange}>
                {tier.maxSeats
                  ? `${formatUsdWholeFromCents(tier.minSeats * tier.unitCents)} – ${formatUsdWholeFromCents(tier.maxSeats * tier.unitCents)} / year`
                  : `${formatUsdWholeFromCents(tier.minSeats * tier.unitCents)}+ / year`}
              </Text>
              <View style={[styles.savings, tier.featured ? styles.savingsGold : styles.savingsBase]}>
                <Text style={[styles.savingsText, tier.featured && styles.goldBtnText]}>{tier.discountLabel}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => applyPreset(tier.minSeats === 10 ? 25 : tier.minSeats)}
                style={[styles.outlineBtn, tier.featured && styles.goldBtn]}
              >
                <Text style={tier.featured ? styles.goldBtnText : styles.outlineBtnText}>Select {tier.label.replace(" Seats", "")} Tier</Text>
              </Pressable>
            </View>
          ))}
        </View>
        <View style={styles.freeBanner}>
          <Text style={styles.freeTitle}>Teachers, Studio Directors & Administrators Are Always Free</Text>
          <Text style={styles.freeBody}>Only student seats count toward the annual license. Teacher and admin seats stay $0 and are never added to the student seat count.</Text>
          <Text style={styles.freeTag}>$0 / Faculty Seat</Text>
        </View>
        <View style={[styles.featureGrid, mid && styles.featureGridMid]}>
          {FEATURES.map((feature) => (
            <View key={feature.title} style={[styles.featureCard, mid && styles.featureCardMid]}>
              <Text style={styles.featureTitle}>{feature.title}</Text>
              <Text style={styles.featureBody}>{feature.body}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.container, styles.section]} nativeID="estimator" onLayout={(event) => { sectionY.current.estimator = event.nativeEvent.layout.y; }}>
        <Text style={styles.kicker}>2  LIVE INTERACTIVE ESTIMATOR</Text>
        <Text style={styles.sectionTitle}>Build Your Institutional Estimate</Text>
        <Text style={styles.sectionSub}>
          Adjust student seats, free faculty accounts, and optional print materials. Each print item uses its own unit count for volume pricing.
        </Text>
        <View style={[styles.estimatorGrid, wide && styles.estimatorGridWide]}>
          <View style={[styles.panel, wide && styles.panelWide]}>
            <Text style={styles.controlLabel}>Student Seats (Annual License)</Text>
            <Text style={styles.hint}>Minimum 10 seats · Maximum 100,000 · Volume tier updates automatically</Text>
            <TextInput
              accessibilityLabel="Student seat count"
              keyboardType="number-pad"
              value={seats}
              onChangeText={(value) => {
                setSeats(value);
                syncFormQuantities(value);
              }}
              style={styles.numInput}
            />
            <View style={styles.presetRow}>
              {[25, 50, 100, 250].map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => applyPreset(preset)}
                  style={[styles.presetBtn, seats === String(preset) && styles.presetBtnActive]}
                >
                  <Text style={[styles.presetText, seats === String(preset) && styles.presetTextActive]}>{preset} Seats</Text>
                </Pressable>
              ))}
            </View>
            {activeTier ? (
              <Text style={styles.activeTier}>
                {activeTier.id} Tier · {formatUsdWholeFromCents(activeTier.unitCents)}/student/yr
              </Text>
            ) : null}
            {quote.ok !== true && quote.field === "studentSeats" ? <Text style={styles.errorText}>{quote.message}</Text> : null}

            <Text style={[styles.controlLabel, styles.blockGap]}>
              Teachers & Admins <Text style={styles.freeInline}>FREE</Text>
            </Text>
            <Text style={styles.hint}>Integer 0 or more · billed at $0 · never added to student seats</Text>
            <TextInput
              accessibilityLabel="Free teacher and admin seats"
              keyboardType="number-pad"
              value={teachers}
              onChangeText={(value) => {
                setTeachers(value);
                syncFormQuantities(seats, value);
              }}
              style={styles.numInput}
            />
            {quote.ok !== true && quote.field === "teacherAdminSeats" ? <Text style={styles.errorText}>{quote.message}</Text> : null}

            <View style={styles.addonHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.controlLabel}>Optional Physical Materials & Print Add-Ons (Line 2)</Text>
                <Text style={styles.hint}>Separate invoice line item · 1–9 units use the 10–49 rate and are confirmed on quote</Text>
              </View>
              <Pressable onPress={matchPrintToSeats} style={styles.matchBtn}>
                <Text style={styles.matchBtnText}>Match Selected to Seats</Text>
              </Pressable>
            </View>
            {PRINT_CATALOG.map((item) => {
              const enabled = printOn[item.id];
              const qty = parseIntegerInput(printQty[item.id] || "0");
              const rate = enabled && qty && qty > 0 ? printRateCents(item.id, qty) : null;
              return (
                <View key={item.id} style={[styles.addonRow, enabled && styles.addonRowOn]}>
                  <Pressable onPress={() => togglePrint(item.id)} style={styles.addonCopy}>
                    <Text style={styles.addonName}>{enabled ? "☑" : "☐"} {item.name}</Text>
                    <Text style={styles.hint}>
                      {formatUsdWholeFromCents(item.rates.small)} (1–49) · {formatUsdWholeFromCents(item.rates.mid)} (50–99) · {formatUsdWholeFromCents(item.rates.bulk)} (100+)
                    </Text>
                  </Pressable>
                  <TextInput
                    accessibilityLabel={`${item.name} quantity`}
                    keyboardType="number-pad"
                    value={printQty[item.id]}
                    onChangeText={(value) => updatePrint(item.id, value)}
                    style={styles.addonQty}
                  />
                  <Text style={styles.addonRate}>{rate ? `${formatUsdWholeFromCents(rate)} / ${item.unitNoun}` : "—"}</Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.panel, styles.panelGold, wide && styles.panelWide]}>
            <Text style={styles.summaryTitle}>Itemized Estimate</Text>
            {quote.ok === true ? (
              <>
                <Text style={styles.lineLabel}>LINE 1 · ANNUAL SOFTWARE LICENSE</Text>
                <View style={styles.summaryLine}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.summaryName}>{quote.line1.seats.toLocaleString("en-US")} Student Seats</Text>
                    <Text style={styles.hint}>
                      {formatUsdWholeFromCents(quote.line1.unitCents)} / student / year · {seatTierFor(quote.line1.seats).segment}
                    </Text>
                  </View>
                  <Text style={styles.summaryAmt}>{formatUsdFromCents(quote.line1.totalCents)}</Text>
                </View>
                <View style={styles.summaryLine}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.summaryName}>{quote.teacherAdmin.count} Teachers & Admins</Text>
                    <Text style={styles.hint}>Never added to the student seat count</Text>
                  </View>
                  <Text style={styles.freeAmt}>$0.00 (Free)</Text>
                </View>
                <Text style={styles.lineLabel}>LINE 2 · PHYSICAL MATERIALS</Text>
                {quote.line2.length === 0 ? (
                  <Text style={styles.hint}>None selected (software-only deployment)</Text>
                ) : (
                  quote.line2.map((line) => (
                    <View key={line.item} style={styles.summaryLine}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.summaryName}>{line.name}</Text>
                        <Text style={styles.hint}>
                          {line.qty.toLocaleString("en-US")} × {formatUsdWholeFromCents(line.unitCents)} · tier {line.tier}
                          {line.confirmedOnQuote ? " · confirmed on quote" : ""}
                        </Text>
                      </View>
                      <Text style={styles.summaryAmt}>{formatUsdFromCents(line.totalCents)}</Text>
                    </View>
                  ))
                )}
                {hasPrint ? (
                  <View style={styles.summaryLine}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.summaryName}>Carrier Shipping</Text>
                      <Text style={styles.hint}>{SHIPPING_LABEL}</Text>
                    </View>
                    <Text style={styles.mutedAmt}>Quoted separately</Text>
                  </View>
                ) : null}
                {hasSmallPrint ? <Text style={styles.note}>{SMALL_PRINT_NOTE}</Text> : null}
                <View style={styles.totalBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.totalLabel}>Estimated Annual Total</Text>
                    <Text style={styles.hint}>Line 1 + Line 2, excluding pass-through shipping and tax</Text>
                  </View>
                  <Text style={styles.totalVal}>{formatUsdFromCents(quote.estimatedTotalCents)}</Text>
                </View>
              </>
            ) : (
              <Text style={styles.errorText}>{quote.message}</Text>
            )}
          </View>
        </View>
      </View>

      <View style={[styles.container, styles.section]} nativeID="materials" onLayout={(event) => { sectionY.current.materials = event.nativeEvent.layout.y; }}>
        <Text style={styles.kicker}>3  LINE 2 · OPTIONAL PRINT & MERCH</Text>
        <Text style={styles.sectionTitle}>Physical Materials & Print Add-Ons</Text>
        <Text style={styles.sectionSub}>
          Each item is priced by its own unit count. Orders of 1–9 units use the 10–49 rate and are confirmed on quote. Shipping is {SHIPPING_LABEL.toLowerCase()}.
        </Text>
        {PRINT_CATALOG.map((item) => (
          <View key={item.id} style={styles.materialCard}>
            <Text style={styles.addonName}>{item.name}</Text>
            <Text style={styles.hint}>{item.format}</Text>
            <View style={styles.materialRates}>
              <Text style={styles.materialRate}>1–49: {formatUsdWholeFromCents(item.rates.small)}</Text>
              <Text style={styles.materialRate}>50–99: {formatUsdWholeFromCents(item.rates.mid)}</Text>
              <Text style={styles.materialRate}>100+: {formatUsdWholeFromCents(item.rates.bulk)}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={[styles.container, styles.section]} nativeID="checkout" onLayout={(event) => { sectionY.current.checkout = event.nativeEvent.layout.y; }}>
        <Text style={styles.kicker}>4  INSTITUTIONAL QUOTE REQUEST</Text>
        <Text style={styles.sectionTitle}>Request a Quote, Invoice, or Purchase Order</Text>
        <Text style={styles.sectionSub}>
          Version 1 is a Direct Invoice / ACH / PO request. No card is charged on this page. Adult institutional contacts only — do not include student names or student records.
        </Text>
        <View style={styles.panel}>
          {successId ? (
            <View style={styles.successBox}>
              <Text style={styles.successTitle}>Quote request received</Text>
              <Text style={styles.sectionSub}>
                Reference {successId}. Our institutional team will follow up by email with the itemized quote. No payment was collected.
              </Text>
            </View>
          ) : (
            <>
              <View style={[styles.formGrid, mid && styles.formGridMid]}>
                <Field label="Organization Name" required error={errors.organizationName} wide={mid}>
                  <TextInput value={form.organizationName} onChangeText={(organizationName) => { setForm({ ...form, organizationName }); setErrors((current) => ({ ...current, organizationName: undefined })); }} style={styles.input} placeholder="Westside Conservatory of Music" placeholderTextColor={C.muted} />
                </Field>
                <Field label="Organization Type" required error={errors.organizationType} wide={mid}>
                  <View style={styles.chipWrap}>
                    {ORGANIZATION_TYPES.map((type) => (
                      <Pressable key={type} onPress={() => setForm({ ...form, organizationType: type })} style={[styles.chip, form.organizationType === type && styles.chipOn]}>
                        <Text style={[styles.chipText, form.organizationType === type && styles.chipTextOn]}>{type}</Text>
                      </Pressable>
                    ))}
                  </View>
                </Field>
                <Field label="Primary Contact Name" required error={errors.contactName} wide={mid}>
                  <TextInput value={form.contactName} onChangeText={(contactName) => { setForm({ ...form, contactName }); setErrors((current) => ({ ...current, contactName: undefined })); }} style={styles.input} placeholder="Full name" placeholderTextColor={C.muted} />
                </Field>
                <Field label="Work / Institutional Email" required error={errors.contactEmail} wide={mid}>
                  <TextInput value={form.contactEmail} onChangeText={(contactEmail) => { setForm({ ...form, contactEmail }); setErrors((current) => ({ ...current, contactEmail: undefined })); }} style={styles.input} keyboardType="email-address" autoCapitalize="none" placeholder="director@school.edu" placeholderTextColor={C.muted} />
                </Field>
                <Field label="Contact Phone" error={errors.contactPhone} wide={mid}>
                  <TextInput value={form.contactPhone} onChangeText={(contactPhone) => setForm({ ...form, contactPhone })} style={styles.input} keyboardType="phone-pad" placeholder="Optional" placeholderTextColor={C.muted} />
                </Field>
                <Field label="Student Seat Count (Min. 10)" required error={errors.studentSeats} wide={mid}>
                  <TextInput
                    value={form.studentSeats}
                    onChangeText={(studentSeats) => {
                      setForm({ ...form, studentSeats });
                      setSeats(studentSeats);
                    }}
                    style={styles.input}
                    keyboardType="number-pad"
                  />
                </Field>
                <Field label="Free Teacher & Admin Seats ($0)" error={errors.teacherAdminSeats} wide={mid}>
                  <TextInput
                    value={form.teacherAdminSeats}
                    onChangeText={(teacherAdminSeats) => {
                      setForm({ ...form, teacherAdminSeats });
                      setTeachers(teacherAdminSeats);
                    }}
                    style={styles.input}
                    keyboardType="number-pad"
                  />
                </Field>
                <Field label="Softcover Workbooks" error={errors.softcover} wide={mid}>
                  <TextInput value={form.softcover} onChangeText={(softcover) => { setForm({ ...form, softcover }); setPrintOn({ ...printOn, softcover: softcover !== "0" }); setPrintQty({ ...printQty, softcover }); }} style={styles.input} keyboardType="number-pad" />
                </Field>
                <Field label="Hardcover Full-Color Booklets" error={errors.hardcover} wide={mid}>
                  <TextInput value={form.hardcover} onChangeText={(hardcover) => { setForm({ ...form, hardcover }); setPrintOn({ ...printOn, hardcover: hardcover !== "0" }); setPrintQty({ ...printQty, hardcover }); }} style={styles.input} keyboardType="number-pad" />
                </Field>
                <Field label="Student Kits" error={errors.kits} wide={mid}>
                  <TextInput value={form.kits} onChangeText={(kits) => { setForm({ ...form, kits }); setPrintOn({ ...printOn, kits: kits !== "0" }); setPrintQty({ ...printQty, kits }); }} style={styles.input} keyboardType="number-pad" />
                </Field>
              </View>

              <Field label="Preferred Billing Method" required error={errors.billingMethod}>
                <View style={styles.chipWrap}>
                  {BILLING_METHODS.map((method) => (
                    <Pressable key={method} onPress={() => setForm({ ...form, billingMethod: method })} style={[styles.chip, form.billingMethod === method && styles.chipOn]}>
                      <Text style={[styles.chipText, form.billingMethod === method && styles.chipTextOn]}>{method}</Text>
                    </Pressable>
                  ))}
                </View>
              </Field>
              {form.billingMethod === "Purchase Order (PO)" ? (
                <Field label="PO Number" required error={errors.poNumber}>
                  <TextInput value={form.poNumber} onChangeText={(poNumber) => { setForm({ ...form, poNumber }); setErrors((current) => ({ ...current, poNumber: undefined })); }} style={styles.input} placeholder="PO reference" placeholderTextColor={C.muted} />
                </Field>
              ) : null}

              {(parseIntegerInput(form.softcover || "0") || 0) + (parseIntegerInput(form.hardcover || "0") || 0) + (parseIntegerInput(form.kits || "0") || 0) > 0 ? (
                <View style={[styles.formGrid, mid && styles.formGridMid]}>
                  <Field label="Shipping Address Line 1" required error={errors.line1} wide={mid}>
                    <TextInput value={form.shipping.line1} onChangeText={(line1) => { setForm({ ...form, shipping: { ...form.shipping, line1 } }); setErrors((current) => ({ ...current, line1: undefined })); }} style={styles.input} />
                  </Field>
                  <Field label="Shipping Address Line 2" error={errors.line2} wide={mid}>
                    <TextInput value={form.shipping.line2} onChangeText={(line2) => setForm({ ...form, shipping: { ...form.shipping, line2 } })} style={styles.input} />
                  </Field>
                  <Field label="City" required error={errors.city} wide={mid}>
                    <TextInput value={form.shipping.city} onChangeText={(city) => { setForm({ ...form, shipping: { ...form.shipping, city } }); setErrors((current) => ({ ...current, city: undefined })); }} style={styles.input} />
                  </Field>
                  <Field label="State / Region" required error={errors.state} wide={mid}>
                    <TextInput value={form.shipping.state} onChangeText={(state) => { setForm({ ...form, shipping: { ...form.shipping, state } }); setErrors((current) => ({ ...current, state: undefined })); }} style={styles.input} />
                  </Field>
                  <Field label="ZIP / Postal Code" required error={errors.zip} wide={mid}>
                    <TextInput value={form.shipping.zip} onChangeText={(zip) => { setForm({ ...form, shipping: { ...form.shipping, zip } }); setErrors((current) => ({ ...current, zip: undefined })); }} style={styles.input} />
                  </Field>
                  <Field label="Country" required error={errors.country} wide={mid}>
                    <TextInput value={form.shipping.country} onChangeText={(country) => { setForm({ ...form, shipping: { ...form.shipping, country } }); setErrors((current) => ({ ...current, country: undefined })); }} style={styles.input} />
                  </Field>
                </View>
              ) : null}

              <Field label="Request Type" required error={errors.requestType}>
                <View style={styles.chipWrap}>
                  <Pressable onPress={() => setForm({ ...form, requestType: "quote" })} style={[styles.chip, form.requestType === "quote" && styles.chipOn]}>
                    <Text style={[styles.chipText, form.requestType === "quote" && styles.chipTextOn]}>Request a Quote</Text>
                  </Pressable>
                  <Pressable onPress={() => setForm({ ...form, requestType: "purchase" })} style={[styles.chip, form.requestType === "purchase" && styles.chipOn]}>
                    <Text style={[styles.chipText, form.requestType === "purchase" && styles.chipTextOn]}>Request Invoice / PO Processing</Text>
                  </Pressable>
                </View>
              </Field>
              <Field label="Notes" error={errors.notes}>
                <TextInput value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} style={[styles.input, styles.notes]} multiline placeholder="PO details, delivery notes, or billing questions" placeholderTextColor={C.muted} />
              </Field>
              <View style={styles.honeypot} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <TextInput value={form.website} onChangeText={(website) => setForm({ ...form, website })} autoComplete="off" />
              </View>
              <Pressable onPress={() => { setForm({ ...form, consent: !form.consent }); setErrors((current) => ({ ...current, consent: undefined })); }} style={styles.consentRow}>
                <Text style={styles.consentText}>{form.consent ? "☑" : "☐"} I am authorized to request pricing for this organization.</Text>
              </Pressable>
              {errors.consent ? <Text style={styles.errorText}>{errors.consent}</Text> : null}
              {errors.form ? <Text style={styles.errorText}>{errors.form}</Text> : null}
              {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
              {quote.ok === true ? (
                <Text style={styles.formTotal}>
                  Estimate {formatUsdFromCents(quote.estimatedTotalCents)} · Teachers free · Shipping quoted separately
                </Text>
              ) : (
                <Text style={styles.errorText}>{quote.message}</Text>
              )}
              <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void onSubmit()} style={[styles.goldBtn, submitting && styles.disabled]}>
                {submitting ? <ActivityIndicator color={C.goldText} /> : <Text style={styles.goldBtnText}>Submit Quote Request</Text>}
              </Pressable>
            </>
          )}
        </View>
      </View>

      <View style={[styles.container, styles.footer]}>
        <Text style={styles.footerStrong}>Nova Tutoring · Night Studio Institutional & Bulk Licensing</Text>
        <Pressable onPress={() => void Linking.openURL(`mailto:${B2B_CONTACT_EMAIL}`)}>
          <Text style={styles.footerLink}>{B2B_CONTACT_EMAIL}</Text>
        </Pressable>
        <Text style={styles.footerCopy}>Individual learners: see Night Studio plans in the app</Text>
        <Text style={styles.footerCopy}>Direct Invoice, ACH & Purchase Orders · All prices in USD</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.canvas },
  pageContent: { paddingBottom: 48 },
  container: { width: "100%", maxWidth: 1160, alignSelf: "center", paddingHorizontal: 20 },
  header: { borderBottomWidth: 1, borderBottomColor: C.border, backgroundColor: "rgba(6,14,33,0.96)", paddingVertical: 14 },
  headerInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  headerInnerCompact: { flexWrap: "wrap" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  brandBadge: { width: 30, height: 30, borderRadius: 8, backgroundColor: C.gold, alignItems: "center", justifyContent: "center" },
  brandBadgeText: { color: C.goldText, fontWeight: "800" },
  brandName: { color: C.text, fontWeight: "800", fontSize: 15 },
  brandDot: { color: C.muted },
  brandSub: { color: C.goldSoft, fontWeight: "700" },
  navRow: { flexDirection: "row", gap: 16, flexWrap: "wrap" },
  navLink: { color: C.secondary, fontSize: 13 },
  goldBtn: { backgroundColor: C.gold, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" },
  goldBtnSm: { backgroundColor: C.gold, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  goldBtnText: { color: C.goldText, fontWeight: "800" },
  outlineBtn: { borderWidth: 1, borderColor: C.borderStrong, borderRadius: 10, paddingVertical: 10, alignItems: "center", marginTop: 8 },
  outlineBtnText: { color: C.text, fontWeight: "700" },
  heroWrap: { paddingTop: 28 },
  hero: { backgroundColor: C.surface, borderWidth: 1, borderColor: "rgba(245,196,81,0.24)", borderRadius: 20, padding: 24, gap: 12 },
  eyebrow: { color: C.goldSoft, fontSize: 11, fontWeight: "700", letterSpacing: 1.1 },
  heroTitle: { color: "#FFFFFF", fontSize: 32, fontWeight: "800", lineHeight: 38 },
  heroGold: { color: C.gold },
  heroLead: { color: C.secondary, fontSize: 16, lineHeight: 24 },
  heroMeta: { color: C.muted, fontSize: 13 },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { borderWidth: 1, borderColor: "rgba(245,196,81,0.30)", backgroundColor: "rgba(245,196,81,0.11)", borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  pillText: { color: C.text, fontSize: 12, fontWeight: "600" },
  pillEmerald: { backgroundColor: "rgba(52,211,153,0.12)", borderColor: "rgba(52,211,153,0.32)" },
  pillEmeraldText: { color: "#D1FAE5", fontSize: 12, fontWeight: "600" },
  section: { paddingTop: 36, gap: 10 },
  kicker: { color: C.goldSoft, fontSize: 12, fontWeight: "800", letterSpacing: 1 },
  sectionTitle: { color: "#FFFFFF", fontSize: 26, fontWeight: "800" },
  sectionSub: { color: C.secondary, fontSize: 14, lineHeight: 21 },
  tierGrid: { gap: 12, marginTop: 8 },
  tierGridWide: { flexDirection: "row" },
  tierGridMid: { flexDirection: "row", flexWrap: "wrap" },
  tierCard: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 18, gap: 6 },
  tierCardWide: { flex: 1 },
  tierCardFeatured: { borderColor: C.gold, borderWidth: 2, backgroundColor: C.surface2 },
  featuredBadge: { alignSelf: "flex-start", backgroundColor: C.gold, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  featuredBadgeText: { color: C.goldText, fontSize: 10, fontWeight: "800" },
  tierSeats: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  tierSegment: { color: C.muted, fontSize: 13, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border },
  tierSegmentFeatured: { color: C.goldSoft },
  tierPrice: { color: "#FFFFFF", fontSize: 34, fontWeight: "800" },
  tierUnit: { color: C.muted, fontSize: 13, fontWeight: "500" },
  tierRange: { color: C.secondary, fontSize: 13 },
  savings: { alignSelf: "flex-start", borderRadius: 7, paddingHorizontal: 10, paddingVertical: 5 },
  savingsBase: { backgroundColor: "rgba(255,255,255,0.06)" },
  savingsGold: { backgroundColor: C.gold },
  savingsText: { color: C.secondary, fontWeight: "700", fontSize: 12 },
  freeBanner: { backgroundColor: "rgba(52,211,153,0.10)", borderWidth: 1, borderColor: "rgba(52,211,153,0.32)", borderRadius: 12, padding: 16, gap: 6, marginTop: 8 },
  freeTitle: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  freeBody: { color: C.secondary, fontSize: 13, lineHeight: 19 },
  freeTag: { color: C.emerald, fontWeight: "800" },
  featureGrid: { gap: 10, marginTop: 8 },
  featureGridMid: { flexDirection: "row", flexWrap: "wrap" },
  featureCard: { backgroundColor: "rgba(13,29,59,0.85)", borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 14, gap: 6 },
  featureCardMid: { width: "48%" },
  featureTitle: { color: "#FFFFFF", fontWeight: "700" },
  featureBody: { color: C.muted, fontSize: 13, lineHeight: 19 },
  estimatorGrid: { gap: 16, marginTop: 8 },
  estimatorGridWide: { flexDirection: "row", alignItems: "flex-start" },
  panel: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 18, gap: 10 },
  panelWide: { flex: 1 },
  panelGold: { borderColor: "rgba(245,196,81,0.48)" },
  controlLabel: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  hint: { color: C.muted, fontSize: 12, lineHeight: 18 },
  numInput: { backgroundColor: C.input, borderWidth: 1, borderColor: C.borderStrong, borderRadius: 8, color: "#FFFFFF", paddingHorizontal: 12, paddingVertical: 10, fontWeight: "700", maxWidth: 160 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetBtn: { borderWidth: 1, borderColor: C.border, borderRadius: 7, paddingHorizontal: 10, paddingVertical: 6 },
  presetBtnActive: { borderColor: C.gold, backgroundColor: "rgba(245,196,81,0.12)" },
  presetText: { color: C.secondary, fontSize: 12, fontWeight: "600" },
  presetTextActive: { color: C.goldSoft },
  activeTier: { color: C.gold, fontWeight: "700", fontSize: 12 },
  blockGap: { marginTop: 12 },
  freeInline: { color: C.emerald, fontSize: 12 },
  addonHeader: { flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 8 },
  matchBtn: { borderWidth: 1, borderColor: C.borderStrong, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6 },
  matchBtnText: { color: C.goldSoft, fontSize: 12, fontWeight: "600" },
  addonRow: { borderWidth: 1, borderColor: C.border, borderRadius: 11, padding: 12, gap: 8, backgroundColor: "rgba(6,14,33,0.55)" },
  addonRowOn: { borderColor: "rgba(245,196,81,0.38)", backgroundColor: "rgba(245,196,81,0.06)" },
  addonCopy: { gap: 2 },
  addonName: { color: "#FFFFFF", fontWeight: "700" },
  addonQty: { backgroundColor: C.input, borderWidth: 1, borderColor: C.borderStrong, borderRadius: 7, color: "#FFFFFF", paddingHorizontal: 10, paddingVertical: 8, maxWidth: 120 },
  addonRate: { color: C.goldSoft, fontWeight: "700", fontSize: 12 },
  disabled: { opacity: 0.45 },
  summaryTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  lineLabel: { color: C.goldSoft, fontSize: 11, fontWeight: "800", letterSpacing: 0.8, marginTop: 8 },
  summaryLine: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 6 },
  summaryName: { color: C.text, fontWeight: "600" },
  summaryAmt: { color: "#FFFFFF", fontWeight: "700" },
  freeAmt: { color: C.emerald, fontWeight: "700" },
  mutedAmt: { color: C.muted, fontWeight: "600", fontSize: 12 },
  note: { color: C.goldSoft, fontSize: 12, lineHeight: 18 },
  totalBox: { marginTop: 8, borderWidth: 1, borderColor: "rgba(245,196,81,0.30)", borderRadius: 12, padding: 14, flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: "rgba(6,14,33,0.72)" },
  totalLabel: { color: "#FFFFFF", fontWeight: "800" },
  totalVal: { color: C.gold, fontSize: 26, fontWeight: "800" },
  materialCard: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 14, gap: 6 },
  materialRates: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  materialRate: { color: C.text, fontWeight: "700" },
  formGrid: { gap: 12 },
  formGridMid: { flexDirection: "row", flexWrap: "wrap" },
  field: { gap: 6, width: "100%" },
  fieldWide: { flexGrow: 1, minWidth: 220, flexBasis: 280, width: "auto" },
  fieldLabel: { color: C.secondary, fontSize: 13, fontWeight: "600" },
  req: { color: C.gold },
  input: { backgroundColor: C.input, borderWidth: 1, borderColor: C.borderStrong, borderRadius: 9, color: "#FFFFFF", paddingHorizontal: 12, paddingVertical: 11 },
  notes: { minHeight: 88, textAlignVertical: "top" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: C.borderStrong, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: C.input },
  chipOn: { borderColor: C.gold, backgroundColor: "rgba(245,196,81,0.12)" },
  chipText: { color: C.secondary, fontSize: 12, fontWeight: "600" },
  chipTextOn: { color: C.goldSoft },
  consentRow: { paddingVertical: 6 },
  consentText: { color: C.secondary, fontSize: 13 },
  errorText: { color: C.danger, fontSize: 13 },
  formTotal: { color: C.goldSoft, fontWeight: "700" },
  successBox: { gap: 8 },
  successTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  honeypot: { position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 },
  footer: { paddingTop: 32, gap: 8, borderTopWidth: 1, borderTopColor: C.border, marginTop: 28 },
  footerStrong: { color: C.text, fontWeight: "700" },
  footerLink: { color: C.gold, fontWeight: "700" },
  footerCopy: { color: C.muted, fontSize: 13 },
});
