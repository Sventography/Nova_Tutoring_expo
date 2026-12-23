import React, { memo, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo, Animated, AppState, Easing, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, useWindowDimensions, View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, G, LinearGradient as Fill, Path, RadialGradient, Stop } from "react-native-svg";
import { useCoins } from "../app/context/CoinsContext";
import { useUser } from "../app/context/UserContext";
import { displayedBalance, subscribeCoinRewards, type CoinReward } from "../features/learning/coinCelebration";

const star = "M 128 67 Q 130 62 133 67 L 144 98 H 177 Q 183 98 178 103 L 151 123 L 161 154 Q 163 161 157 157 L 131 138 L 103 158 Q 97 161 100 154 L 110 123 L 83 103 Q 78 98 85 98 H 117 Z";
const trails = "M 47 147 Q 63 133 92 119 Q 96 118 94 122 Q 68 138 53 155 Z M 57 160 Q 74 140 96 128 Q 100 126 98 130 Q 80 145 64 166 Z M 69 172 Q 80 153 95 143 Q 99 141 97 145 L 78 178 Z";
const diamond = "M0 -11 Q1 -1 8 0 Q1 1 0 11 Q-1 1 -8 0 Q-1 -1 0 -11";
const sparks = [
  [29, 73, 1.1], [53, 43, .45], [105, 10, .45], [180, 28, .8], [215, 74, .55],
  [226, 143, 1.25], [194, 196, .55], [150, 225, .6], [45, 187, .85], [14, 127, .45],
];

// The shooting star is embossed in the same coin at every resolution.
const Medallion = memo(function Medallion({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 240 240">
      <Defs>
        <Fill id="novaRim" x1="10%" y1="0%" x2="85%" y2="100%">
          <Stop offset="0" stopColor="#fff9b1" /><Stop offset=".3" stopColor="#ffd33c" />
          <Stop offset=".53" stopColor="#fff5b4" /><Stop offset=".73" stopColor="#ffb427" />
          <Stop offset="1" stopColor="#ffed84" />
        </Fill>
        <Fill id="novaFace" x1="20%" y1="0%" x2="75%" y2="100%">
          <Stop offset="0" stopColor="#e47f04" /><Stop offset=".48" stopColor="#ffc637" />
          <Stop offset="1" stopColor="#ef8c06" />
        </Fill>
        <Fill id="novaStamp" x1="50%" y1="0%" x2="50%" y2="100%">
          <Stop offset="0" stopColor="#fffef1" /><Stop offset=".55" stopColor="#fff6a0" />
          <Stop offset="1" stopColor="#ffcc32" />
        </Fill>
      </Defs>
      <Circle cx="120" cy="124" r="87" fill="#b7580a" stroke="#f89c18" strokeWidth="2" />
      <Circle cx="120" cy="118" r="87" fill="url(#novaRim)" stroke="#fff2a5" strokeWidth="2" />
      <Circle cx="120" cy="118" r="81" fill="none" stroke="#da810c" strokeWidth="4" strokeDasharray="1 6" />
      <Circle cx="120" cy="118" r="75" fill="url(#novaFace)" stroke="#ffe991" strokeWidth="2" />
      <Circle cx="120" cy="118" r="73" stroke="#cf7208" strokeWidth="2" fill="none" />
      <G transform="translate(0 4)" fill="#be6100" stroke="#be6100" strokeWidth="2">
        <Path d={star} /><Path d={trails} />
      </G>
      <Path d={star} fill="url(#novaStamp)" stroke="#ffffbc" strokeWidth="2" strokeLinejoin="round" />
      <Path d={trails} fill="#fff3a5" />
      <Path d={diamond} fill="white" transform="translate(65 54) scale(1.45)" />
      <Path d={diamond} fill="#ffffe9" transform="translate(183 177) scale(.8)" />
    </Svg>
  );
});

function SmallCoin({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 240 240">
      <Circle cx="120" cy="120" r="105" fill="#ec9613" stroke="#ffe88a" strokeWidth="20" />
      <Path d={star} fill="#fff3ac" transform="translate(-81 -46) scale(1.52)" />
    </Svg>
  );
}

// Project a cylindrical rim as the face turns around its vertical axis.
// Each slice shares the same spin and follows its own projected depth.
// The native driver can render the turn without a second GL context.
const TurningCoin = memo(function TurningCoin({ size, progress }: { size: number; progress: Animated.Value }) {
  const frames = Array.from({ length: 25 }, (_, i) => i);
  const inputRange = frames.map(i => .46 * i / 24);
  const angles = frames.map(i => 2 * Math.PI * (1 - i / 24) ** 2);
  const depth = angles.map(angle => Math.abs(Math.sin(angle)) * size * .038);
  const turn = progress.interpolate({
    inputRange, outputRange: angles.map(angle => `${angle}rad`), extrapolate: "clamp",
  });
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={{
        position: "absolute", left: size * .462, width: size * .076, top: size * .13, height: size * .74,
        backgroundColor: "#d8851c", borderRadius: size * .016,
        transform: [{ scaleX: progress.interpolate({
          inputRange, outputRange: angles.map(a => Math.abs(Math.sin(a))), extrapolate: "clamp",
        }) }],
      }} />
      {[-1, -.75, -.5, -.25, 0, .25, .5, .75, 1].map((z, i) => (
        <Animated.View key={i} style={[StyleSheet.absoluteFill, {
          transform: [
            { translateX: progress.interpolate({ inputRange, outputRange: depth.map(d => d * z), extrapolate: "clamp" }) },
            { rotateY: turn },
          ],
        }]}>
          {z === 1 ? <Medallion size={size} /> : (
            <View style={{
              position: "absolute", top: size * .13, left: size * .13,
              width: size * .74, height: size * .74, borderRadius: size * .37,
              backgroundColor: i % 2 ? "#eda62c" : "#ae5a09",
            }} />
          )}
        </Animated.View>
      ))}
    </View>
  );
});

const BonusShower = memo(function BonusShower({ progress, width, height }: { progress: Animated.Value; width: number; height: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden>
      {Array.from({ length: 18 }, (_, i) => {
        const start = .24 * ((i * 7) % 18) / 18;
        const duration = .56 + .13 * (i % 3) / 2;
        const reach = height * (.54 + (i % 5) * .11);
        const size = 20 + 6 * (i % 4);
        const phases = Array.from({ length: 13 }, (_, step) => step / 12);
        const inputRange = phases.map(t => start + t * duration);
        const x = width * ((i % 2 ? 1 : -1) * (.17 + .04 * Math.floor(i / 2)));
        const y = phases.map(t => -4 * reach * t * (1 - t));
        const curve = (outputRange: number[]) => progress.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
        return (
          <Animated.View key={i} style={{
            position: "absolute", left: width / 2 - size / 2, bottom: -size,
            opacity: curve(phases.map(t => t < .65 ? 1 : Math.max(0, (1 - t) / .35))),
            transform: [
              { perspective: 240 }, { translateX: curve(phases.map(t => x * (.48 + t))) },
              { translateY: curve(y) },
              { rotateY: progress.interpolate({
                inputRange, outputRange: phases.map(t => `${t * (i % 2 ? 720 : -540)}deg`), extrapolate: "clamp",
              }) },
            ],
          }}><SmallCoin size={size} /></Animated.View>
        );
      })}
    </View>
  );
});

type Props = {
  reward: CoinReward; balance: number; reducedMotion: boolean; onDismiss: () => void;
};

export function CoinCelebrationView({ reward, balance, reducedMotion, onDismiss }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = height - insets.top - insets.bottom;
  const compact = usableHeight < 600;
  const wide = usableHeight < 495 && width - insets.left - insets.right >= 500;
  const size = wide
    ? Math.min(usableHeight * .56, width * .34, 240)
    : Math.max(94, Math.min(width * .76, usableHeight * .39, 330));
  const progress = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const [transfer, setTransfer] = useState(reducedMotion ? 1 : 0);
  const { amount } = reward;

  useEffect(() => {
    if (reducedMotion) {
      progress.setValue(1);
      setTransfer(1);
      return;
    }
    progress.setValue(0);
    setTransfer(0);
    const id = progress.addListener(({ value }) => {
      setTransfer(Math.max(0, Math.min(1, (value - .47) / .43)));
    });
    const animation = Animated.timing(progress, {
      toValue: 1, duration: reward.shower ? 2850 : 2200, easing: Easing.linear, useNativeDriver: Platform.OS !== "web",
    });
    animation.start(({ finished }) => { if (finished) setTransfer(1); });
    return () => { progress.removeListener(id); animation.stop(); };
  }, [progress, amount, reducedMotion, reward.shower]);

  const curve = (inputRange: number[], outputRange: number[]) =>
    progress.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
  const unit = amount === 1 ? "Nova Coin" : "Nova Coins";
  const total = displayedBalance(balance, amount, reducedMotion ? 1 : transfer);
  return (
    <LinearGradient colors={["#061126", "#0b2550", "#101538", "#050b20"]} style={styles.screen}>
      {reward.shower && !reducedMotion && <BonusShower progress={progress} height={height} width={width} />}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, {
          paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16,
          paddingHorizontal: Math.max(18, insets.left, insets.right),
        }]}
      >
        <View accessible accessibilityLabel={reward.label + ". " + amount.toLocaleString() + " " + unit + " earned. Balance " + balance.toLocaleString()}
          style={styles.summary}>
          <Text style={[styles.label, reward.shower && styles.bonusLabel]} maxFontSizeMultiplier={1.6}>{reward.label}</Text>
          <View style={[styles.stage, wide && styles.wide]}>
            <View style={{ height: size, width: size }}>
              <Svg width={size * 1.65} height={size * 1.65} style={{ position: "absolute", left: -size * .325, top: -size * .325 }}>
                <Defs>
                  <RadialGradient id="novaGlow" cx="50%" cy="50%" rx="50%" ry="50%">
                    <Stop offset="0" stopColor="#ffdc69" stopOpacity=".8" />
                    <Stop offset=".44" stopColor="#36dacf" stopOpacity=".27" />
                    <Stop offset="1" stopColor="#3284f8" stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Circle cx="50%" cy="50%" r="50%" fill="url(#novaGlow)" />
              </Svg>
              <Animated.View style={[StyleSheet.absoluteFill, { transform: [
                { scale: curve([0, .17, .27, 1], [.4, 1.09, 1, 1]) },
                { rotate: progress.interpolate({ inputRange: [0, .23, .35, 1], outputRange: ["-22deg", "4deg", "0deg", "0deg"] }) },
              ] }]}>
                {reducedMotion ? <Medallion size={size} /> : <TurningCoin size={size} progress={progress} />}
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: curve([0, .28, .53, 1], [.3, 1.18, 1, 1]) }] }]}>
                <Svg width={size} height={size} viewBox="0 0 240 240">
                  {sparks.map(([x, y, scale], i) => (
                    <Path key={i} d={diamond} fill={i % 3 ? "#ffe788" : "#72fff5"}
                      transform={"translate(" + x + " " + y + ") scale(" + scale + ")"} />
                  ))}
                </Svg>
              </Animated.View>
            </View>
            <View style={styles.stats}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.amount, { fontSize: compact ? 54 : 80 }]}>
                +{amount.toLocaleString()}
              </Text>
              <Text style={[styles.unit, compact && { fontSize: 22 }]}>{unit}</Text>
              <Animated.View style={[styles.balance, { marginTop: compact ? 20 : 38,
                transform: [{ scale: curve([0, .86, .93, 1], [1, 1, 1.055, 1]) }] }]}>
                <Text style={styles.caption}>Balance</Text>
                <SmallCoin size={24} />
                <Text adjustsFontSizeToFit numberOfLines={1} style={styles.total}>{total.toLocaleString()}</Text>
                {!reducedMotion && [0, .12, .24].map((delay, i) => {
                  const travel = [.24 + delay, .36 + delay, .54 + delay];
                  return (
                    <Animated.View key={i} pointerEvents="none" style={[styles.flyingCoin, {
                      opacity: curve([travel[0], travel[1], travel[2] - .04, travel[2]], [0, 1, 1, 0]),
                      transform: [
                        { translateY: curve(travel, wide ? [-size * .38, -size * .1, 0] : [-size * .72, -size * .52, 0]) },
                        { translateX: curve(travel, wide ? [-size, -size * .59, 0] : [size * .25, size * .47 - i * 6, 0]) },
                        { scale: curve(travel, [.5, 1.15, .75]) },
                      ],
                    }]}><SmallCoin size={28} /></Animated.View>
                  );
                })}
              </Animated.View>
            </View>
          </View>
        </View>
        <Pressable onPress={onDismiss} accessibilityRole="button" style={({ pressed }) => [
          styles.button, { marginTop: compact ? 22 : 42 }, pressed && styles.pressed,
        ]}>
          <Text style={styles.action}>Continue</Text>
        </Pressable>
      </ScrollView>
    </LinearGradient>
  );
}

function RewardHost({ owner }: { owner: string | null }) {
  const { coins, ready, loading } = useCoins();
  const [queue, setQueue] = useState<CoinReward[]>([]);
  const [reduced, setReduced] = useState(true);
  const reward = queue[0];
  const dismiss = React.useCallback(() => {
    // A timer and a tap landing together must not skip the next bonus.
    setQueue(rest => reward && rest[0]?.id === reward.id ? rest.slice(1) : rest);
  }, [reward]);

  useEffect(() => {
    let live = true;
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (live) setReduced(v); }).catch(() => {});
    const off = subscribeCoinRewards(owner, item => {
      if (AppState.currentState === "active") setQueue(rest => [...rest, item]);
    });
    const state = AppState.addEventListener("change", next => { if (next !== "active") setQueue([]); });
    return () => { live = false; off(); state?.remove(); motion?.remove(); };
  }, [owner]);

  // Wait for acknowledgement by the visible wallet, discarding a failed
  // refresh instead of replaying a claim after a later unrelated sync.
  const balance = reward?.balance ?? coins;
  const valid = !!reward && ready && Number.isSafeInteger(coins) &&
    Number.isSafeInteger(balance) && coins >= balance && balance >= reward.amount;
  useEffect(() => {
    if (!reward) return;
    if (!valid && !loading) dismiss();
  }, [reward, valid, dismiss, loading]);
  useEffect(() => {
    if (!valid) return;
    const timer = setTimeout(dismiss, reward.shower ? 5400 : 4100);
    return () => clearTimeout(timer);
  }, [reward, valid, dismiss]);
  if (!valid) return null;

  return (
    <Modal animationType="none" statusBarTranslucent navigationBarTranslucent
      supportedOrientations={["portrait", "landscape"]} onRequestClose={dismiss}>
      <CoinCelebrationView key={reward.id} reward={reward} balance={balance}
        reducedMotion={reduced} onDismiss={dismiss} />
    </Modal>
  );
}

export default function CoinCelebration() {
  const { supabaseUserId, ready } = useUser();
  return ready ? <RewardHost key={supabaseUserId ?? "guest"} owner={supabaseUserId} /> : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  summary: { width: "100%", alignItems: "center" },
  stage: { alignItems: "center", width: "100%" },
  wide: { flexDirection: "row", justifyContent: "center", gap: 20 },
  stats: { alignItems: "center", flexShrink: 1, maxWidth: "100%" },
  label: { color: "#73f4e7", fontSize: 14, fontWeight: "800", letterSpacing: 2.6, textTransform: "uppercase", textAlign: "center" },
  bonusLabel: { backgroundColor: "#091c39", borderRadius: 16, overflow: "hidden", paddingVertical: 10, paddingHorizontal: 16, letterSpacing: 1.8 },
  amount: { color: "#ffdf70", fontWeight: "900", letterSpacing: -2.5, textAlign: "center" },
  unit: { color: "#fff", fontSize: 28, fontWeight: "800" },
  balance: { flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 36, paddingHorizontal: 22,
    paddingVertical: 13, backgroundColor: "#091c39", borderWidth: 1, borderColor: "#2e546e", maxWidth: "100%" },
  caption: { color: "#b7cedf", fontSize: 16, fontWeight: "600", marginRight: 6 },
  total: { flexShrink: 1, color: "#fff", fontSize: 23, fontWeight: "800", fontVariant: ["tabular-nums"] },
  flyingCoin: { position: "absolute", left: "50%", top: "50%", marginLeft: -14, marginTop: -14 },
  button: { paddingVertical: 16, width: "100%", maxWidth: 322, alignItems: "center", borderRadius: 30,
    backgroundColor: "#57f0dc", borderBottomColor: "#18b9b3", borderBottomWidth: 4 },
  pressed: { opacity: .83 },
  action: { fontWeight: "800", fontSize: 18, color: "#051934" },
});
