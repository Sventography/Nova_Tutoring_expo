// app/(onboarding)/tutorial.tsx

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  BackHandler,
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "../_lib/screenChrome";
import * as Haptics from "expo-haptics";

const TUTORIAL_KEY =
  "onboarding.tutorial.done.v2";

type Slot = "top" | "center" | "bottom";

type Slide = {
  key: string;
  title: string;
  body: string;
  image: any;
  slot: Slot;
  offsetY: number;
};

function justifyFor(
  slot: Slot
): "flex-start" | "center" | "flex-end" {
  if (slot === "top") return "flex-start";
  if (slot === "bottom") return "flex-end";
  return "center";
}

export default function Tutorial() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } =
    useWindowDimensions();

  const compactLayout = fontScale >= 1.5 || height < 520;

  const listRef =
    useRef<FlatList<Slide> | null>(null);

  const [index, setIndex] = useState(0);
  const currentIndexRef = useRef(index);
  currentIndexRef.current = index;
  const [finishing, setFinishing] =
    useState(false);

  const slides: Slide[] = useMemo(
    () => [
      {
        key: "welcome",
        title: "Welcome to Nova",
        body:
          "Try a free lesson in Discover. No account needed.",
        image: require("../assets/tutorial/nova_welcome.png"),
        slot: "top",
        offsetY: 0,
      },
      {
        key: "login",
        title: "Your Profile",
        body:
          "Learn as a guest, or log in for your saved account progress.",
        image: require("../assets/tutorial/nova_login.png"),
        slot: "center",
        offsetY: 0,
      },
      {
        key: "tabs",
        title: "Tabs",
        body:
          "Use the tabs to return to lessons, your Island and Journal.",
        image: require("../assets/tutorial/nova_tabs.png"),
        slot: "center",
        offsetY: 0,
      },
      {
        key: "ask",
        title: "Ask",
        body:
          "Ask by typing or voice. AI needs consent and available questions.",
        image: require("../assets/tutorial/nova_questions.png"),
        slot: "center",
        offsetY: -6,
      },
      {
        key: "earn",
        title: "Earn Coins",
        body:
          "Nova Coins are the only currency you earn by learning.",
        image: require("../assets/tutorial/nova_earn_coins.png"),
        slot: "center",
        offsetY: -6,
      },
      {
        key: "usecoins",
        title: "Use Coins",
        body:
          "Spend Nova Coins on digital items in the Shop.",
        image: require("../assets/tutorial/nova_use_coins.png"),
        slot: "center",
        offsetY: -8,
      },
      {
        key: "shipping",
        title: "Shipping",
        body:
          "Physical items use a separate checkout for payment and shipping.",
        image: require("../assets/tutorial/nova_shipping_screen.png"),
        slot: "bottom",
        offsetY: -10,
      },
      {
        key: "lunis",
        title: "Meet Lunis",
        body:
          "Lunis helps guide your learning and progress.",
        image: require("../assets/tutorial/nova_lunis_intro.png"),
        slot: "center",
        offsetY: 0,
      },
    ],
    []
  );

  const buzz = async () => {
    if (Platform.OS !== "web") {
      await Haptics.selectionAsync().catch(
        () => {}
      );
    }
  };

  const finish = async () => {
    if (finishing) return;

    setFinishing(true);
    await buzz();

    try {
      await AsyncStorage.setItem(
        TUTORIAL_KEY,
        "1"
      );
    } catch (error) {
      console.warn(
        "[Tutorial] Could not save completion:",
        error
      );
    }

    (router as any).replace("/");
  };

  const goTo = async (
    nextIndex: number
  ) => {
    const clamped = Math.max(
      0,
      Math.min(
        slides.length - 1,
        nextIndex
      )
    );

    listRef.current?.scrollToOffset({
      offset: clamped * width,
      animated: true,
    });

    setIndex(clamped);
  };

  // Match the visible Previous control without intercepting Back at the first slide.
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (finishing) return true;
      if (index === 0) return false;
      void goTo(index - 1);
      return true;
    });
    return () => subscription.remove();
  }, [index, finishing, width]));

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: currentIndexRef.current * width, animated: false });
  }, [width]);

  useEffect(() => {
    if (index > 0) AccessibilityInfo.announceForAccessibility(
      `Step ${index + 1} of ${slides.length}. ${slides[index].title}. ${slides[index].body}`
    );
  }, [index, slides]);

  const next = async () => {
    if (finishing) return;

    await buzz();

    if (index >= slides.length - 1) {
      await finish();
      return;
    }

    await goTo(index + 1);
  };

  return (
    <View style={[styles.screen, { paddingTop: topSafePadding(insets.top, 16) }]}>
      <FlatList
        ref={(ref) => {
          listRef.current = ref;
        }}
        data={slides}
        horizontal
        pagingEnabled
        snapToInterval={width}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={
          false
        }
        keyExtractor={(item) => item.key}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={5}
        getItemLayout={(_, itemIndex) => ({
          length: width,
          offset: width * itemIndex,
          index: itemIndex,
        })}
        onMomentumScrollEnd={(event) => {
          const nextIndex = Math.round(
            event.nativeEvent.contentOffset.x /
              width
          );
          setIndex(Math.max(0, Math.min(slides.length - 1, nextIndex)));
        }}
        renderItem={({ item }) => (
          <ScrollView
            testID={`tutorial-page-${item.key}`}
            style={{ width }}
            contentContainerStyle={styles.page}
            accessibilityElementsHidden={item.key !== slides[index].key}
            importantForAccessibility={item.key === slides[index].key ? "auto" : "no-hide-descendants"}
          >
            <Text accessibilityRole="header" style={styles.title}>
              {item.title}
            </Text>
            <Text testID="tutorial-copy" style={styles.body}>
              {item.body}
            </Text>

            <View
              style={[
                styles.stage,
                {
                  justifyContent: justifyFor(
                    item.slot
                  ),
                  height: Math.max(120, Math.min(280, height * 0.34 / Math.max(1, fontScale))),
                },
              ]}
            >
              <Image
                testID={`tutorial-illustration-${item.key}`}
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no"
                source={item.image}
                resizeMode="contain"
                style={[
                  styles.image,
                  {
                    transform: [
                      {
                        translateY:
                          item.offsetY,
                      },
                    ],
                  },
                ]}
              />
            </View>
          </ScrollView>
        )}
      />

      <View testID="tutorial-actions" style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
        <Text style={styles.progress}>{`Step ${index + 1} of ${slides.length}`}</Text>
        <View style={[styles.dots, compactLayout && styles.hidden]} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {slides.map(
            (slide, dotIndex) => (
              <View
                key={slide.key}
                style={[
                  styles.dot,
                  dotIndex === index &&
                    styles.dotActive,
                ]}
              />
            )
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: finishing, busy: finishing }}
          onPress={next}
          disabled={finishing}
          style={[
            styles.primaryBtn,
            finishing && styles.disabled,
          ]}
        >
          <Text style={styles.primaryText}>
            {finishing
              ? "Opening Nova…"
              : index ===
                slides.length - 1
              ? "Finish tour"
              : "Next"}
          </Text>
        </Pressable>

        <View style={styles.secondaryActions}>
        {index > 0 && <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous step"
          onPress={() => void goTo(index - 1)}
          disabled={finishing}
          accessibilityState={{ disabled: finishing }}
          style={[styles.skipButton, styles.secondaryAction]}
        >
          <Text style={styles.skip}>Back</Text>
        </Pressable>}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip tour"
          accessibilityHint="Returns to the start screen, where you can continue as a guest."
          accessibilityState={{ disabled: finishing, busy: finishing }}
          onPress={finish}
          disabled={finishing}
          style={[styles.skipButton, styles.secondaryAction]}
        >
          <Text style={styles.skip}>
            Skip
          </Text>
        </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "black",
  },
  page: {
    flexGrow: 1,
    alignItems: "center",
    paddingHorizontal: 18,
  },
  title: {
    color: "white",
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    color: "#c7d5e4",
    fontSize: 16,
    marginTop: 12,
    textAlign: "center",
    lineHeight: 24,
    maxWidth: 380,
  },
  stage: {
    width: "100%",
    alignItems: "center",
    marginTop: 16,
  },
  image: {
    width: "94%",
    height: "100%",
  },
  hidden: { display: "none" },
  secondaryActions: { flexDirection: "row", gap: 12 },
  secondaryAction: { flex: 1 },
  footer: {
    flexShrink: 0,
    paddingTop: 8,
    paddingHorizontal: 18,
    gap: 8,
  },
  progress: { color: "#c7d5e4", fontSize: 14, textAlign: "center" },
  dots: {
    minHeight: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: "#3b3b48",
  },
  dotActive: {
    width: 18,
    backgroundColor: "#00e5ff",
  },
  primaryBtn: {
    backgroundColor: "#00e5ff",
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
  },
  primaryText: {
    textAlign: "center",
    fontWeight: "800",
    color: "black",
    fontSize: 16,
  },
  skipButton: {
    minHeight: Math.max(48, BACK_TAP_TARGET),
    justifyContent: "center",
  },
  skip: {
    color: "#c7d5e4",
    fontSize: 16,
    textAlign: "center",
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.6,
  },
});