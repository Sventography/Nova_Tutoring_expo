import React, { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { NIGHT_STUDIO_INCLUDED_FOOTNOTE, NIGHT_STUDIO_PLAN_GUIDANCE, plansForPeriod, type NightStudioPeriod, type NightStudioPlan } from "./pricing";
import { b2bBannerCopy, shouldShowWebCheckout, webSavingsCopy } from "./storefront";
import { nightStudioB2bUrl, nightStudioWebPricingUrl } from "./urls";
import { createStoreSession, getStoreKit } from "../commerce/storeKit";
import { fetchNightStudioProducts, purchaseNightStudioPlan, type NightStudioStoreProduct } from "./nightStudioIap";
import { planByProductId } from "./pricing";
import { StudioText } from "./StudioText";
import { NIGHT_STUDIO_THEME as T } from "./theme";

type Props = {
  visible: boolean;
  expired: boolean;
  storefrontCountry: string | null;
  accountToken: string | null;
  onClose: () => void;
  onPurchased: (productId: string) => void;
};

export function DemoPaywallModal({ visible, expired, storefrontCountry, accountToken, onClose, onPurchased }: Props) {
  const [period, setPeriod] = useState<NightStudioPeriod>("annual");
  const [products, setProducts] = useState<NightStudioStoreProduct[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const usStorefront = shouldShowWebCheckout(storefrontCountry);
  const b2b = b2bBannerCopy(storefrontCountry);
  const plans = useMemo(() => plansForPeriod(period), [period]);
  const onPurchasedRef = useRef(onPurchased);
  onPurchasedRef.current = onPurchased;

  useEffect(() => {
    if (!visible) return;
    let live = true;
    void fetchNightStudioProducts().then((next) => { if (live) setProducts(next); });
    let purchaseSub: { remove: () => void } | undefined;
    const session = createStoreSession((store) => {
      try {
        purchaseSub = store.purchaseUpdatedListener((purchase) => {
          const productId = String(purchase?.productId || purchase?.id || "").trim();
          if (!planByProductId(productId)) return;
          onPurchasedRef.current(productId);
          void store.finishTransaction({ purchase, isConsumable: false }).catch(() => {});
        });
      } catch {
        // StoreKit listeners are unavailable on web and unsigned builds.
      }
    }, () => { purchaseSub?.remove(); });
    void session.open();
    return () => {
      live = false;
      session.dispose();
    };
  }, [visible]);

  async function buy(plan: NightStudioPlan) {
    setBusyId(plan.id);
    setNotice("");
    try {
      const result = await purchaseNightStudioPlan(plan.appleProductId, accountToken);
      if (result === "unavailable") {
        setNotice("This plan is not in the App Store yet. You can keep browsing topics, and plans will appear here when they go live.");
        return;
      }
      onPurchased(plan.appleProductId);
      setNotice("Apple is confirming the subscription. Night Studio will unlock when the purchase is available on this device.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The purchase could not start. Try again in a moment.");
    } finally {
      setBusyId(null);
    }
  }

  async function openUrl(url: string) {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
      await Linking.openURL(url);
    } catch {
      setNotice("That page could not be opened on this device.");
    }
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <StudioText accessibilityRole="header" style={styles.title}>
              {expired ? "Your free demo has ended" : "Continue Night Studio"}
            </StudioText>
            <Pressable accessibilityRole="button" accessibilityLabel="Close plans" onPress={onClose} style={styles.close}>
              <Ionicons name="close" size={22} color={T.champagne} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <StudioText style={styles.lead}>
              {expired
                ? "Your free demo has expired. Keep learning, hone a skill you already have, or start a new one by viewing subscription pricing."
                : "Keep learning, hone a skill you already have, or start a new one. Choose a Night Studio plan to continue."}
            </StudioText>
            <StudioText style={styles.guidance}>{NIGHT_STUDIO_PLAN_GUIDANCE}</StudioText>
            <View style={styles.toggle}>
              {(["monthly", "annual"] as const).map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: period === value }}
                  onPress={() => setPeriod(value)}
                  style={[styles.toggleBtn, period === value && styles.toggleOn]}
                >
                  <StudioText style={[styles.toggleText, period === value && styles.toggleTextOn]}>
                    {value === "monthly" ? "Monthly" : "Annual"}
                  </StudioText>
                </Pressable>
              ))}
            </View>
            {plans.map((plan) => {
              const storePrice = products.find((product) => product.id === plan.appleProductId)?.priceLabel;
              return (
                <View key={plan.id} style={[styles.card, plan.preferred && styles.preferredCard]}>
                  <View style={styles.cardTop}>
                    <StudioText style={styles.planName}>{plan.name}</StudioText>
                    {plan.preferred ? (
                      <View style={styles.badge}><StudioText style={styles.badgeText}>Preferred</StudioText></View>
                    ) : null}
                  </View>
                  <StudioText style={styles.price}>{storePrice || plan.priceLabel}</StudioText>
                  {plan.perks.map((perk) => (
                    <StudioText key={perk} style={styles.perk}>{perk}</StudioText>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Subscribe to ${plan.name} ${plan.period}`}
                    disabled={busyId === plan.id}
                    onPress={() => void buy(plan)}
                    style={styles.buy}
                  >
                    <StudioText style={styles.buyText}>{busyId === plan.id ? "Opening…" : "Subscribe"}</StudioText>
                  </Pressable>
                </View>
              );
            })}
            <View style={styles.included}>
              <StudioText style={styles.includedTitle}>What's included?</StudioText>
              <StudioText style={styles.includedCopy}>{NIGHT_STUDIO_INCLUDED_FOOTNOTE}</StudioText>
            </View>
            {usStorefront ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="Save more by subscribing on our website"
                onPress={() => void openUrl(nightStudioWebPricingUrl())}
                style={styles.webLink}
              >
                <StudioText style={styles.webText}>{webSavingsCopy()}</StudioText>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={b2b.title}
              onPress={() => void openUrl(nightStudioB2bUrl())}
              style={styles.b2b}
            >
              <StudioText style={styles.b2bTitle}>{b2b.title}</StudioText>
              <StudioText style={styles.b2bAction}>{b2b.action}</StudioText>
            </Pressable>
            {notice ? <StudioText accessibilityLiveRegion="polite" style={styles.notice}>{notice}</StudioText> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(7,7,9,0.78)", justifyContent: "flex-end", alignItems: "center" },
  sheet: {
    maxHeight: "92%", width: "100%", maxWidth: 560, backgroundColor: T.bg,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: T.border,
  },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingTop: 16, gap: 12 },
  title: { flex: 1, fontSize: 24, lineHeight: 30, fontWeight: "800", color: T.champagne },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { padding: 18, gap: 12, paddingBottom: 36 },
  lead: { color: T.muted },
  guidance: { color: T.champagne, fontSize: 15, lineHeight: 22 },
  toggle: { flexDirection: "row", backgroundColor: T.surface, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: T.hairline },
  toggleBtn: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  toggleOn: { backgroundColor: T.gold },
  toggleText: { color: T.muted, fontWeight: "800" },
  toggleTextOn: { color: T.ink },
  card: { borderWidth: 1, borderColor: T.hairline, backgroundColor: T.card, borderRadius: 18, padding: 16, gap: 8 },
  preferredCard: { borderColor: T.gold },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  planName: { fontSize: 20, lineHeight: 26, fontWeight: "800" },
  badge: { backgroundColor: T.gold, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: T.ink, fontWeight: "800", fontSize: 12 },
  price: { color: T.champagne, fontSize: 22, lineHeight: 28, fontWeight: "800" },
  perk: { color: T.muted, fontSize: 14, lineHeight: 20 },
  included: { gap: 4, paddingTop: 4 },
  includedTitle: { color: T.champagne, fontWeight: "800", fontSize: 14 },
  includedCopy: { color: T.muted, fontSize: 13, lineHeight: 19 },
  buy: { minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: T.gold, marginTop: 4 },
  buyText: { color: T.ink, fontWeight: "800" },
  webLink: { paddingVertical: 8 },
  webText: { color: T.champagne, textDecorationLine: "underline" },
  b2b: { borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, borderRadius: 16, padding: 16, gap: 6 },
  b2bTitle: { fontWeight: "800", fontSize: 17 },
  b2bAction: { color: T.champagne, fontWeight: "700" },
  notice: { color: T.champagne },
});
