import React, { useEffect, useRef, useState } from "react";
import { useDecorativeMotion } from "../../features/immersive/useDecorativeMotion";
import {
  Image,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  legendaryVisualForId,
  stageArtForCompanion,
  stageFrameFor,
  type LegendaryVisual,
  type PresenceMotion,
} from "./companionStageArt";

type CompanionPresenceProps = {
  companionId?: string | null;
  image?: ImageSourcePropType | null;
  legendary?: LegendaryVisual | null;
  motion?: PresenceMotion;
  motionToken?: number;
  fallbackLabel?: string | null;
};

const SWEEP_EASING = Easing.inOut(Easing.cubic);

/**
 * The floating companion's body: the full illustration, a ground shadow,
 * a slow breath, and a small reaction. Legendary companions add a still
 * aura and one light sweep. Motion runs on the UI thread and stops on
 * unmount. Reduce Motion keeps the pose and the reaction mark, without
 * travel.
 */
export default function CompanionPresence({
  companionId,
  image,
  legendary,
  motion = "idle",
  motionToken = 0,
  fallbackLabel,
}: CompanionPresenceProps) {
  const { paused, reduced: prefersStill } = useDecorativeMotion();
  const reduced = paused || prefersStill;
  const lastCue = useRef(0);
  const [stageFailed, setStageFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const art = stageArtForCompanion(companionId);
  const stageSource = stageFailed ? null : (art?.source ?? null);
  // Some catalog entries and stage portraits point at the same bundled image.
  const catalogSource = imageFailed || (stageFailed && image === art?.source) ? null : (image ?? null);
  const source = stageSource ?? catalogSource;
  const legendaryLook =
    legendary ?? legendaryVisualForId(companionId);
  const isLegendary = !!legendaryLook;
  const frame = stageFrameFor(companionId, isLegendary);
  const scene = art?.kind === "scene";

  const breath = useSharedValue(0);
  const sway = useSharedValue(0);
  const blink = useSharedValue(0);
  const hop = useSharedValue(0);
  const lean = useSharedValue(0);
  const expression = useSharedValue(0);
  const sweep = useSharedValue(-1.2);
  const frameWidth = useSharedValue(frame.width);
  const reducedSV = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    reducedSV.value = reduced ? 1 : 0;
    frameWidth.value = frame.width;
  }, [frame.width, frameWidth, reduced, reducedSV]);

  useEffect(() => {
    cancelAnimation(breath);
    cancelAnimation(sway);
    cancelAnimation(blink);
    if (reduced) {
      breath.value = 0;
      sway.value = 0.5;
      blink.value = 0;
      return;
    }

    breath.value = withRepeat(
      withTiming(1, {
        duration: 2600,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true
    );
    sway.value = withRepeat(
      withTiming(1, {
        duration: 6200,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true
    );
    blink.value = withRepeat(
      withSequence(
        withDelay(3400, withTiming(1, { duration: 90 })),
        withTiming(0, { duration: 150 })
      ),
      -1,
      false
    );

    return () => {
      cancelAnimation(breath);
      cancelAnimation(sway);
      cancelAnimation(blink);
    };
  }, [blink, breath, reduced, sway]);

  useEffect(() => {
    cancelAnimation(sweep);
    if (!isLegendary || reduced) {
      sweep.value = -1.2;
      return;
    }
    sweep.value = -1.15;
    sweep.value = withRepeat(
      withSequence(
        withTiming(1.15, { duration: 880, easing: SWEEP_EASING }),
        withDelay(6800, withTiming(-1.15, { duration: 1 }))
      ),
      -1,
      false
    );
    return () => cancelAnimation(sweep);
  }, [companionId, isLegendary, reduced, sweep]);

  useEffect(() => {
    cancelAnimation(hop);
    cancelAnimation(lean);
    cancelAnimation(expression);

    const fresh = !!motionToken && motionToken !== lastCue.current;
    lastCue.current = motionToken;
    if (paused || !fresh) {
      expression.value = 0;
      hop.value = 0;
      lean.value = 0;
      return;
    }
    const showExpression = motion !== "idle";
    expression.value = showExpression
      ? withSequence(
          withTiming(1, { duration: 140 }),
          withDelay(motion === "delight" ? 760 : 520, withTiming(0, { duration: 260 }))
        )
      : 0;

    if (reduced) {
      hop.value = 0;
      lean.value = 0;
      return;
    }

    if (motion === "hop" || motion === "delight") {
      hop.value = withSequence(
        withTiming(motion === "delight" ? -18 : -14, {
          duration: 170,
          easing: Easing.out(Easing.quad),
        }),
        withSpring(0, { damping: 12, stiffness: 170, mass: 0.6 })
      );
    } else if (motion === "settle") {
      hop.value = withSequence(
        withTiming(-6, { duration: 220, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 280 })
      );
    } else {
      hop.value = withTiming(0, { duration: 160 });
    }

    if (motion === "lean" || motion === "delight") {
      lean.value = withSequence(
        withTiming(1, { duration: 160 }),
        withTiming(-0.65, { duration: 200 }),
        withTiming(0, { duration: 220 })
      );
    } else {
      lean.value = withTiming(0, { duration: 180 });
    }

    return () => {
      cancelAnimation(hop);
      cancelAnimation(lean);
      cancelAnimation(expression);
    };
  }, [companionId, expression, hop, lean, motion, motionToken, paused, reduced]);

  useEffect(() => {
    return () => {
      cancelAnimation(breath);
      cancelAnimation(sway);
      cancelAnimation(blink);
      cancelAnimation(hop);
      cancelAnimation(lean);
      cancelAnimation(expression);
      cancelAnimation(sweep);
    };
  }, [blink, breath, expression, hop, lean, sway, sweep]);

  const auraStyle = useAnimatedStyle((): any => ({
    opacity: reducedSV.value
      ? 0.34
      : 0.24 + breath.value * 0.2 + expression.value * 0.28,
    transform: [
      { translateX: reducedSV.value ? 0 : (sway.value * 2 - 1) * -7 },
      { translateY: reducedSV.value ? 0 : breath.value * 8 },
      { scale: reducedSV.value ? 1 : 0.94 + breath.value * 0.1 },
    ],
  }));

  const shadowStyle = useAnimatedStyle((): any => ({
    opacity: 0.42 + breath.value * 0.08 + hop.value / 70,
    transform: [
      {
        scaleX: 1 + breath.value * 0.06 + hop.value / 80,
      },
    ],
  }));

  const figureStyle = useAnimatedStyle((): any => {
    const drift = reducedSV.value ? 0 : (sway.value * 2 - 1) * 2.4;
    const rise = reducedSV.value ? 0 : breath.value * -3.5 + hop.value;
    const squash = reducedSV.value ? 1 : 1 - blink.value * 0.045;
    return {
      transform: [
        { translateX: drift + lean.value * 5 },
        { translateY: rise },
        { rotate: `${lean.value * 6}deg` },
        {
          scaleX:
            (reducedSV.value ? 1 : 1 - breath.value * 0.012) *
            (1 + hop.value / 280),
        },
        {
          scaleY:
            (reducedSV.value ? 1 : 1 + breath.value * 0.032) *
            squash *
            (1 - hop.value / 190),
        },
      ],
    };
  });

  const sweepStyle = useAnimatedStyle((): any => ({
    opacity: interpolate(
      sweep.value,
      [-1.15, -0.45, 0, 0.45, 1.15],
      [0, 0.42, 0.72, 0.42, 0]
    ),
    transform: [
      {
        translateX: interpolate(
          sweep.value,
          [-1.15, 1.15],
          [-frameWidth.value * 0.75, frameWidth.value * 0.75]
        ),
      },
      { rotate: "18deg" },
    ],
  }));

  const moteStyle = useAnimatedStyle((): any => ({
    opacity: expression.value,
    transform: [
      {
        translateY: reducedSV.value
          ? 0
          : interpolate(expression.value, [0, 1], [8, -14]),
      },
    ],
  }));

  useEffect(() => {
    setStageFailed(false);
    setImageFailed(false);
  }, [companionId, image]);

  const label = (fallbackLabel || companionId || "Friend").trim() || "Friend";

  const accent = legendaryLook?.accent ?? "#67E8F9";
  const soft = legendaryLook?.accentSoft ?? "rgba(103,232,249,0.22)";

  return (
    <View
      pointerEvents="none"
      style={[styles.stage, { width: frame.width, height: frame.height }]}
    >
      {isLegendary ? (
        <Animated.View
          style={[
            styles.aura,
            auraStyle,
            {
              backgroundColor: soft,
              shadowColor: accent,
              width: frame.width * 0.92,
              height: frame.width * 0.72,
            },
          ]}
        />
      ) : null}

      <Animated.View
        style={[
          styles.shadow,
          shadowStyle,
          {
            width: frame.width * (scene ? 0.72 : 0.46),
            backgroundColor: isLegendary ? accent : "rgba(0,0,0,0.55)",
          },
        ]}
      />

      <Animated.View style={[styles.figure, figureStyle, frame]}>
        <View
          style={[
            styles.artClip,
            frame,
            scene
              ? [
                  styles.sceneCard,
                  {
                    borderColor: isLegendary
                      ? accent
                      : "rgba(226,232,240,0.28)",
                  },
                ]
              : null,
          ]}
        >
          {source ? (
            <Image
              key={stageSource ? "stage" : "catalog"}
              source={source}
              resizeMode="contain"
              style={styles.art}
              fadeDuration={0}
              onError={() => {
                if (stageSource) setStageFailed(true);
                else setImageFailed(true);
              }}
            />
          ) : (
            <View style={styles.fallback} accessibilityLabel={label}>
              <Text style={styles.fallbackMark}>★</Text>
              <Text style={styles.fallbackLabel} numberOfLines={2}>
                {label}
              </Text>
            </View>
          )}
          {isLegendary ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.sweep, sweepStyle, { height: frame.height * 0.72 }]}
            >
              <LinearGradient
                colors={[
                  "rgba(255,255,255,0)",
                  "rgba(255,255,255,0.92)",
                  "rgba(255,255,255,0)",
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ) : null}
        </View>

        <Animated.Text
          style={[
            styles.mote,
            moteStyle,
            { color: isLegendary ? legendaryLook?.secondary ?? accent : "#FDE68A" },
          ]}
        >
          {isLegendary ? "✦" : "♪"}
        </Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "visible",
  },
  aura: {
    position: "absolute",
    bottom: 8,
    borderRadius: 999,
    shadowOpacity: 0.85,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 0 },
  },
  shadow: {
    position: "absolute",
    bottom: 2,
    height: 12,
    borderRadius: 999,
    opacity: 0.45,
  },
  figure: {
    alignItems: "center",
    justifyContent: "flex-end",
  },
  artClip: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  sceneCard: {
    borderRadius: 22,
    borderWidth: 1,
    backgroundColor: "rgba(2,6,16,0.55)",
  },
  art: {
    width: "100%",
    height: "100%",
  },
  fallback: {
    flex: 1,
    backgroundColor: "#102135",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    gap: 4,
  },
  fallbackMark: {
    color: "#FDE68A",
    fontSize: 22,
    fontWeight: "800",
  },
  fallbackLabel: {
    color: "#F8FAFC",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
  },
  sweep: {
    position: "absolute",
    width: 18,
    top: "14%",
  },
  mote: {
    position: "absolute",
    top: -2,
    right: 6,
    fontSize: 16,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
