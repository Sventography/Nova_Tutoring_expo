import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Link, useRouter } from "expo-router";
import { useUser } from "../context/UserContext";
import {
  NIGHT_STUDIO_INSTITUTIONAL_PATH,
  NIGHT_STUDIO_PACKS,
  NIGHT_STUDIO_INCLUDED_FOOTNOTE,
  NIGHT_STUDIO_PLAN_GUIDANCE,
  NIGHT_STUDIO_PLANS,
  type NightStudioBillingPeriod,
} from "../_lib/nightStudioConsumerPlans";
import {
  fetchNightStudioEntitlement,
  openHostedUrl,
  startNightStudioCheckout,
  startNightStudioPortal,
} from "../_lib/nightStudioConsumerApi";

const COLORS = {
  bg: "#070709",
  surface: "#0E0F14",
  gold: "#D4AF37",
  goldSoft: "#F3D37A",
  text: "#F7F1DE",
  muted: "#C8C2B0",
  line: "rgba(212,175,55,0.28)",
  ink: "#070709",
};

export default function NightStudioPricingScreen() {
  const router = useRouter();
  const { session } = useUser();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const signedIn = Boolean(session?.user?.id && session.user.is_anonymous !== true);
  const [period, setPeriod] = useState<NightStudioBillingPeriod>("annual");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [canManage, setCanManage] = useState(false);

  const plans = useMemo(
    () => NIGHT_STUDIO_PLANS.filter((plan) => plan.billingPeriod === period),
    [period],
  );

  useEffect(() => {
    let live = true;
    if (!signedIn) {
      setCanManage(false);
      return;
    }
    void fetchNightStudioEntitlement()
      .then(({ payload }) => {
        if (!live) return;
        const sources = Array.isArray(payload?.sources) ? payload.sources : [];
        setCanManage(sources.some((item: { source?: string; active?: boolean }) => item.source === "stripe" && item.active));
      })
      .catch(() => {
        if (live) setCanManage(false);
      });
    return () => {
      live = false;
    };
  }, [signedIn]);

  async function checkout(body: { plan_id?: string; pack_id?: string }, id: string) {
    setMessage("");
    if (!signedIn) {
      router.push("/sign-in");
      return;
    }
    setBusyId(id);
    try {
      const { response, payload } = await startNightStudioCheckout(body);
      if (payload?.code === "stripe_not_configured" || payload?.error === "stripe_not_configured") {
        setMessage("Web checkout is not available yet. Please try again later.");
        return;
      }
      if (!response.ok || !payload?.url) {
        setMessage(payload?.error || "Checkout could not start. Please try again.");
        return;
      }
      openHostedUrl(String(payload.url));
    } catch {
      setMessage("Checkout could not start. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function manage() {
    setMessage("");
    setBusyId("portal");
    try {
      const { response, payload } = await startNightStudioPortal();
      if (payload?.code === "stripe_not_configured" || payload?.error === "stripe_not_configured") {
        setMessage("Subscription management is not available yet. Please try again later.");
        return;
      }
      if (!response.ok || !payload?.url) {
        setMessage(payload?.error || "Subscription management could not start.");
        return;
      }
      openHostedUrl(String(payload.url));
    } catch {
      setMessage("Subscription management could not start.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.kicker}>NIGHT STUDIO</Text>
        <Text style={styles.title} accessibilityRole="header">
          Consumer pricing
        </Text>
        <Text style={styles.lede}>
          Choose a monthly or annual Night Studio plan. Web prices are lower than the matching in-app prices.
        </Text>
        <Text style={styles.guidance}>{NIGHT_STUDIO_PLAN_GUIDANCE}</Text>
        <View style={styles.toggle} accessibilityRole="tablist">
          {(["monthly", "annual"] as const).map((value) => {
            const selected = period === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setPeriod(value)}
                style={[styles.toggleBtn, selected && styles.toggleBtnOn]}
              >
                <Text style={[styles.toggleText, selected && styles.toggleTextOn]}>
                  {value === "monthly" ? "Monthly" : "Annual"}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.grid, wide && styles.gridWide]}>
        {plans.map((plan) => (
          <View
            key={plan.id}
            style={[styles.card, plan.preferred && styles.cardPreferred, wide && styles.cardWide]}
          >
            {plan.preferred ? <Text style={styles.badge}>Preferred</Text> : <View style={styles.badgeSpacer} />}
            <Text style={styles.planName}>{plan.name}</Text>
            <Text style={styles.price}>{plan.webPrice}</Text>
            <Text style={styles.iap}>
              vs. <Text style={styles.strike}>{plan.iapPrice}</Text> in-app
              {plan.billingPeriod === "annual" ? " annual" : ""}
            </Text>
            <Text style={styles.save}>{plan.webSavingsLabel}</Text>
            {plan.combinedAnnualSavings ? (
              <Text style={styles.combined}>{plan.combinedAnnualSavings}</Text>
            ) : null}
            <Text style={styles.caps}>{plan.caps}</Text>
            {plan.perks.map((perk) => (
              <Text key={perk} style={styles.perk}>{perk}</Text>
            ))}
            <Text style={styles.blurb}>{plan.blurb}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void checkout({ plan_id: plan.id }, plan.id)}
              style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
            >
              <Text style={styles.ctaText}>
                {busyId === plan.id ? "Starting checkout…" : signedIn ? "Continue to checkout" : "Sign in to subscribe"}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.included}>
        <Text style={styles.includedTitle}>What's included?</Text>
        <Text style={styles.includedCopy}>{NIGHT_STUDIO_INCLUDED_FOOTNOTE}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Optional add-on packs</Text>
        <Text style={styles.sectionCopy}>
          Top up sessions or voice minutes after you have an eligible plan.
        </Text>
        <View style={[styles.grid, wide && styles.gridWide]}>
          {NIGHT_STUDIO_PACKS.map((pack) => (
            <View key={pack.id} style={[styles.pack, wide && styles.cardWide]}>
              <Text style={styles.planName}>{pack.name}</Text>
              <Text style={styles.price}>{pack.webPrice}</Text>
              <Text style={styles.muted}>{pack.eligibility}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void checkout({ pack_id: pack.id }, pack.id)}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>
                  {busyId === pack.id ? "Starting checkout…" : "Buy pack"}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <Link href={NIGHT_STUDIO_INSTITUTIONAL_PATH} asChild>
          <Pressable accessibilityRole="link" style={styles.footerLink}>
            <Text style={styles.footerLinkText}>Schools, Studios & Teams</Text>
          </Pressable>
        </Link>
        {signedIn && canManage ? (
          <Pressable accessibilityRole="button" onPress={() => void manage()} style={styles.footerLink}>
            <Text style={styles.footerLinkText}>
              {busyId === "portal" ? "Opening subscription management…" : "Manage Subscription"}
            </Text>
          </Pressable>
        ) : null}
        {message ? (
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            {message}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.bg },
  content: { paddingHorizontal: 20, paddingVertical: 36, gap: 28, maxWidth: 1120, width: "100%", alignSelf: "center" },
  hero: { gap: 12 },
  kicker: { color: COLORS.gold, fontSize: 13, letterSpacing: 2.4, fontWeight: "800" },
  title: { color: COLORS.text, fontSize: 36, lineHeight: 42, fontWeight: "800" },
  lede: { color: COLORS.muted, fontSize: 17, lineHeight: 26, maxWidth: 640 },
  guidance: { color: COLORS.text, fontSize: 16, lineHeight: 24, maxWidth: 720 },
  caps: { color: COLORS.goldSoft, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  perk: { color: COLORS.muted, fontSize: 15, lineHeight: 22 },
  toggle: {
    flexDirection: "row",
    alignSelf: "flex-start",
    backgroundColor: COLORS.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 4,
    gap: 4,
  },
  toggleBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, justifyContent: "center" },
  toggleBtnOn: { backgroundColor: COLORS.gold },
  toggleText: { color: COLORS.goldSoft, fontSize: 16, fontWeight: "700" },
  toggleTextOn: { color: COLORS.ink },
  grid: { gap: 16 },
  gridWide: { flexDirection: "row", flexWrap: "wrap" },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 22,
    gap: 8,
  },
  cardPreferred: { borderColor: COLORS.gold, borderWidth: 1.5 },
  cardWide: { flexGrow: 1, flexBasis: 280, maxWidth: 360 },
  badge: {
    alignSelf: "flex-start",
    color: COLORS.ink,
    backgroundColor: COLORS.gold,
    overflow: "hidden",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  badgeSpacer: { height: 24 },
  planName: { color: COLORS.goldSoft, fontSize: 18, fontWeight: "800" },
  price: { color: COLORS.text, fontSize: 32, lineHeight: 38, fontWeight: "800" },
  iap: { color: COLORS.muted, fontSize: 15, lineHeight: 22 },
  strike: { textDecorationLine: "line-through", color: COLORS.muted },
  save: { color: COLORS.goldSoft, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  combined: { color: COLORS.text, fontSize: 15, lineHeight: 22 },
  blurb: { color: COLORS.muted, fontSize: 15, lineHeight: 22, marginBottom: 8 },
  included: { gap: 6 },
  includedTitle: { color: COLORS.goldSoft, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  includedCopy: { color: COLORS.muted, fontSize: 14, lineHeight: 21 },
  cta: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  ctaText: { color: COLORS.ink, fontSize: 16, fontWeight: "800" },
  secondary: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    marginTop: 8,
  },
  secondaryText: { color: COLORS.goldSoft, fontSize: 16, fontWeight: "800" },
  pressed: { opacity: 0.86 },
  section: { gap: 10 },
  sectionTitle: { color: COLORS.text, fontSize: 24, fontWeight: "800" },
  sectionCopy: { color: COLORS.muted, fontSize: 16, lineHeight: 24 },
  pack: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 22,
    gap: 8,
  },
  muted: { color: COLORS.muted, fontSize: 15, lineHeight: 22 },
  footer: { gap: 12, paddingBottom: 24 },
  footerLink: { minHeight: 44, justifyContent: "center" },
  footerLinkText: { color: COLORS.goldSoft, fontSize: 16, fontWeight: "700" },
  message: { color: COLORS.text, fontSize: 15, lineHeight: 22 },
});
