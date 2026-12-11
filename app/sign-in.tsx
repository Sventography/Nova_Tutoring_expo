// app/sign-in.tsx

import React, {
  useRef,
  useState,
} from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import {
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BACK_TAP_TARGET, topSafePadding } from "./_lib/screenChrome";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";

import { useTheme } from "./context/ThemeContext";
import { useUser } from "./context/UserContext";
import { DISCORD_INVITE_URL } from "./constants/community";
import { REGISTRATION_PAUSED } from "../features/privacy/eligibility";
import { showToast } from "./utils/toast";
import { useAuthAlert } from "./_lib/useAuthAlert";

const PENDING_CONFIRMATION_EMAIL_KEY =
  "nova.auth.pending-confirmation-email.v1";

type Mode = "signup" | "login";

function normalizeEmail(
  value: string
): string {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function errorMessage(
  error: any
): string {
  return String(
    error?.message ||
      error ||
      ""
  ).trim();
}

export default function SignInScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { alert, feedback } = useAuthAlert();

  const params =
    useLocalSearchParams<{
      email?: string | string[];
      mode?: string | string[];
    }>();

  const { tokens } = useTheme();

  const {
    loginWithEmailPassword,
    resetPassword,
    ready,
  } = useUser();

  /*
   * Route values are read once as initial state only.
   * They can never overwrite a field while the user is typing.
   */
  const rawInitialMode = Array.isArray(
    params.mode
  )
    ? params.mode[0]
    : params.mode;

  const rawInitialEmail = Array.isArray(
    params.email
  )
    ? params.email[0]
    : params.email;

  const initialLoginEmail =
    normalizeEmail(
      String(rawInitialEmail || "")
    );

  const [mode, setMode] =
    useState<Mode>(() =>
      rawInitialMode === "signup"
        ? "signup"
        : "login"
    );

  const [liEmail, setLiEmail] =
    useState(initialLoginEmail);
  const [
    liPassword,
    setLiPassword,
  ] = useState("");

  const [loading, setLoading] =
    useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const inFlight = useRef(false);
  const passwordRef = useRef<TextInput>(null);
  const authBusy = loading || sendingReset;

  const [
    discordVisible,
    setDiscordVisible,
  ] = useState(false);

  const hapticTap = async () => {
    if (Platform.OS !== "web") {
      try {
        await Haptics.impactAsync(
          Haptics
            .ImpactFeedbackStyle
            .Medium
        );
      } catch {}
    }
  };

  const switchMode = async (
    next: Mode
  ) => {
    if (
      mode === next ||
      authBusy || inFlight.current
    ) {
      return;
    }

    await hapticTap();
    setMode(next);
  };

  const goToMainTabs = () => {
    (router as any).replace(
      "/(tabs)/ask"
    );
  };

  const sendResetEmail = async (
    emailValue: string
  ) => {
    if (inFlight.current || loading) return;

    const email =
      normalizeEmail(emailValue);

    if (!email) {
      alert(
        "Enter your email",
        "Enter the account email first."
      );
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      alert("Invalid email", "Enter a valid email address.");
      return;
    }

    inFlight.current = true;
    setSendingReset(true);

    try {
      await resetPassword(email);

      alert(
        "Check your email",
        "If an account exists for this email, password-reset instructions have been sent. Check your inbox and spam folder."
      );
    } catch (error: any) {
      alert(
        "Could not send reset email",
        errorMessage(error) ||
          "Please try again."
      );
    } finally {
      inFlight.current = false;
      setSendingReset(false);
    }
  };

  const handleLogin = async () => {
    if (authBusy || inFlight.current) return;

    const email =
      normalizeEmail(liEmail);
    const password = liPassword;

    if (
      !email ||
      !password
    ) {
      alert(
        "Missing info",
        "Please enter your email and password."
      );
      return;
    }

    inFlight.current = true;
    setLoading(true);

    try {
      await hapticTap();

      await loginWithEmailPassword(
        email,
        password
      );

      await AsyncStorage.removeItem(
        PENDING_CONFIRMATION_EMAIL_KEY
      );

      await new Promise(
        (resolve) =>
          setTimeout(resolve, 150)
      );

      showToast(
        "Welcome back! You’re signed in."
      );
      goToMainTabs();
    } catch (error: any) {
      const message =
        errorMessage(error);
      const lower =
        message.toLowerCase();

      if (
        lower.includes(
          "confirm your email"
        ) ||
        lower.includes(
          "email not confirmed"
        )
      ) {
        await AsyncStorage.setItem(
          PENDING_CONFIRMATION_EMAIL_KEY,
          email
        );

        alert(
          "Email not confirmed",
          "Enter the code from your Nova Tutoring email, or resend the confirmation message.",
          [
            {
              text: "Cancel",
              style: "cancel",
            },
            {
              text: "Enter Code",
              onPress: () =>
                (router as any).replace(
                  {
                    pathname:
                      "/confirm-email",
                    params: {
                      email,
                    },
                  }
                ),
            },
          ]
        );
      } else {
        alert(
          "Login error",
          message ||
            "Could not log you in right now."
        );
      }
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  const handleOpenDiscord =
    async () => {
      if (
        !DISCORD_INVITE_URL
      ) {
        alert(
          "Discord link not configured",
          "Create a permanent Discord invite and add EXPO_PUBLIC_DISCORD_INVITE_URL to the EAS environment."
        );
        return;
      }

      try {
        setDiscordVisible(false);
        await Linking.openURL(
          DISCORD_INVITE_URL
        );
      } catch {
        alert(
          "Could not open Discord",
          "The Discord invite could not be opened. Please check that the invite is permanent and still valid."
        );
      }
    };

  const isSignup =
    mode === "signup";

  const inputStyle = {
    borderColor: "#71869c",
    backgroundColor: "#101f30",
    color: "#ffffff",
  } as const;

  const cardBackground = {
    backgroundColor: "#07121f",
  } as const;

  return (
    <LinearGradient
      colors={tokens.gradient}
      style={styles.flex}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : Platform.OS === "android" ? "height" : undefined
        }
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: topSafePadding(insets.top, 16), paddingBottom: 12 },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View
            style={[
              styles.card,
              cardBackground,
              {
                borderColor:
                  "#71869c",
              },
            ]}
          >
            <View
              style={[
                styles.headerRow,
                {
                  borderColor:
                    "#71869c",
                },
              ]}
            >
              <Pressable
                style={[
                  styles.headerTab,
                  isSignup &&
                    styles.headerTabActive,
                ]}
                onPress={() =>
                  void switchMode(
                    "signup"
                  )
                }
                disabled={authBusy}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSignup, disabled: authBusy }}
              >
                <Text
                  style={[
                    styles.headerTabText,
                    {
                      color:
                        "#ffffff",
                    },
                  ]}
                >
                  Sign Up
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.headerTab,
                  !isSignup &&
                    styles.headerTabActive,
                ]}
                onPress={() =>
                  void switchMode(
                    "login"
                  )
                }
                disabled={authBusy}
                accessibilityRole="tab"
                accessibilityState={{ selected: !isSignup, disabled: authBusy }}
              >
                <Text
                  style={[
                    styles.headerTabText,
                    {
                      color:
                        "#ffffff",
                    },
                  ]}
                >
                  Log In
                </Text>
              </Pressable>
            </View>

            {isSignup && (
            <Text
              style={[
                styles.subtitle,
                {
                  color:
                    "#c7d5e4",
                },
              ]}
            >
              {REGISTRATION_PAUSED}
            </Text>
            )}

            {!ready ? (
              <Text
                style={[
                  styles.syncText,
                  {
                    color:
                      "#c7d5e4",
                  },
                ]}
              >
                Syncing account
                services…
              </Text>
            ) : null}

            {!isSignup && (
              <View
                style={styles.form}
              >
                <Text
                  style={[
                    styles.label,
                    {
                      color:
                        "#c7d5e4",
                    },
                  ]}
                >
                  Email
                </Text>

                <TextInput
                  value={liEmail}
                  onChangeText={setLiEmail}
                  placeholder="Email address"
                  placeholderTextColor="#a9b9ca"
                  style={[styles.input, inputStyle]}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  keyboardType="email-address"
                  inputMode="email"
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  editable={!authBusy}
                  returnKeyType="next"
                  blurOnSubmit={false}
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  selectionColor={tokens.accent}
                  accessibilityLabel="Login email"
                />

                <Text
                  style={[
                    styles.label,
                    {
                      color:
                        "#c7d5e4",
                    },
                  ]}
                >
                  Password
                </Text>

                <TextInput
                  ref={passwordRef}
                  accessibilityLabel="Password"
                  returnKeyType="go"
                  value={liPassword}
                  onChangeText={
                    setLiPassword
                  }
                  placeholder="••••••••"
                  placeholderTextColor="#a9b9ca"
                  style={[
                    styles.input,
                    inputStyle,
                  ]}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="no"
                  editable={!authBusy}
                  onSubmitEditing={() => {
                    if (!authBusy) {
                      void handleLogin();
                    }
                  }}
                />
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Join the Nova Tutoring Discord"
              accessibilityState={{ disabled: authBusy }}
              onPress={() =>
                setDiscordVisible(
                  true
                )
              }
              disabled={authBusy}
              style={
                styles.discordButton
              }
            >
              <Text
                style={
                  styles.discordText
                }
              >
                Nova community
              </Text>
            </Pressable>
          </View>
        </ScrollView>
        <View
          testID="signin-actions"
          style={[styles.actions, { paddingBottom: Math.max(12, insets.bottom) }]}
        >
          {isSignup ? (
            <Pressable
              accessibilityRole="button"
              style={styles.primaryBtn}
              onPress={() => router.replace("/(tabs)/discover")}
            >
              <Text style={styles.primaryBtnText}>Explore Discover</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: authBusy, busy: loading }}
              onPress={() => void handleLogin()}
              disabled={authBusy}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.pressed,
                authBusy && styles.disabled,
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {loading ? "Logging in…" : "Log In"}
              </Text>
            </Pressable>
          )}
          <View style={styles.actionLinks}>
            {!isSignup && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={sendingReset ? "Sending reset email…" : "Forgot Password?"}
                accessibilityHint="Uses the email address entered above."
                accessibilityState={{ disabled: authBusy, busy: sendingReset }}
                disabled={authBusy}
                onPress={() => void sendResetEmail(liEmail)}
                style={[styles.linkButton, styles.footerLink]}
              >
                <Text style={styles.linkText}>{sendingReset ? "Sending…" : "Reset"}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to Home"
              accessibilityState={{ disabled: authBusy }}
              onPress={() => (router as any).replace("/")}
              disabled={authBusy}
              style={[styles.backButton, styles.footerLink]}
            >
              <Text style={styles.backText}>Home</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={discordVisible}
        transparent
        animationType="fade"
        onRequestClose={() =>
          setDiscordVisible(false)
        }
      >
        <View
          style={
            styles.modalBackdrop
          }
        >
          <View
            style={
              styles.modalCard
            }
            accessibilityViewIsModal
            accessibilityLabel="Nova Tutoring Discord"
          >
            <ScrollView>
            <Text
              style={
                styles.modalTitle
              }
              accessibilityRole="header"
            >
              Join the Nova
              Tutoring Discord
            </Text>

            <Text
              style={styles.modalBody}
            >
              Get study tips,
              updates, sneak peeks,
              and help from the Nova
              community.
            </Text>

            <View
              style={
                styles.modalButtons
              }
            >
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  setDiscordVisible(
                    false
                  )
                }
                style={[
                  styles.modalButton,
                  styles
                    .secondaryModalButton,
                ]}
              >
                <Text
                  style={
                    styles
                      .secondaryModalText
                  }
                >
                  Close
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void handleOpenDiscord()
                }
                style={[
                  styles.modalButton,
                  styles
                    .primaryModalButton,
                ]}
              >
                <Text
                  style={
                    styles
                      .primaryModalText
                  }
                >
                  Open Discord
                </Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {feedback}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "flex-start",
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  card: {
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 12,
  },
  headerRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 14,
    overflow: "hidden",
  },
  headerTab: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 4,
    paddingVertical: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTabActive: {
    backgroundColor:
      "rgba(0,229,255,0.16)",
  },
  headerTabText: {
    fontSize: 16,
    fontWeight: "800",
  },
  subtitle: {
    marginTop: 18,
    textAlign: "center",
    fontSize: 15,
  },
  syncText: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 14,
  },
  form: {
    marginTop: 8,
  },
  label: {
    marginTop: 8,
    marginBottom: 4,
    fontSize: 14,
    fontWeight: "700",
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  actions: {
    flexShrink: 0,
    backgroundColor: "#07121f",
    borderTopWidth: 1,
    borderTopColor: "#71869c",
    paddingTop: 10,
    paddingHorizontal: 16,
    gap: 4,
  },
  actionLinks: { flexDirection: "row", gap: 12 },
  footerLink: { flex: 1, minHeight: 48, paddingVertical: 8 },
  primaryBtn: {
    backgroundColor: "#00e5ff",
    paddingHorizontal: 12,
    paddingVertical: 14,
    marginTop: 0,
    minHeight: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    textAlign: "center",
    color: "#001018",
    fontSize: 16,
    fontWeight: "900",
  },
  linkButton: {
    minHeight: 48,
    justifyContent: "center",
    alignSelf: "center",
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  linkText: {
    color: "#70dfff",
    fontSize: 16,
    textAlign: "center",
    fontWeight: "800",
  },
  discordButton: {
    minHeight: 48,
    justifyContent: "center",
    marginTop: 10,
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  discordText: {
    color: "#79e7ff",
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  backButton: {
    alignSelf: "center",
    minHeight: Math.max(48, BACK_TAP_TARGET),
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  backText: {
    color: "#c7d5e4",
    fontSize: 16,
    textAlign: "center",
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.6,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
    backgroundColor:
      "rgba(0,0,0,0.72)",
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "90%",
    padding: 22,
    borderRadius: 20,
    borderWidth: 1,
    borderColor:
      "rgba(0,229,255,0.55)",
    backgroundColor: "#11131c",
  },
  modalTitle: {
    color: "#ffffff",
    fontSize: 21,
    fontWeight: "900",
    textAlign: "center",
  },
  modalBody: {
    marginTop: 14,
    color: "#c7ccd4",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  modalButtons: {
    marginTop: 22,
    gap: 12,
  },
  modalButton: {
    flex: 1,
    minHeight: 48,
    padding: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryModalButton: {
    borderWidth: 1,
    borderColor: "#59606d",
  },
  primaryModalButton: {
    backgroundColor: "#00e5ff",
  },
  secondaryModalText: {
    color: "#ffffff",
    fontSize: 16,
    textAlign: "center",
    fontWeight: "800",
  },
  primaryModalText: {
    color: "#001018",
    fontSize: 16,
    textAlign: "center",
    fontWeight: "900",
  },
});
