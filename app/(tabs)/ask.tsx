// app/(tabs)/ask.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  FlatList,
  Animated,
  StyleSheet,
  Keyboard,
  TouchableWithoutFeedback,
  ScrollView,
  Modal,
  ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { discoveryForId } from "../_lib/discoveryModel";
import { useIslandDecorations } from "../context/IslandDecorationContext";
import { useCoins } from "../context/CoinsContext";
import { isLegacyArchiveQuestion, openLanternFieldNotes, resolveArchiveReply, type ArchiveReply } from "../_lib/archiveConversation";
import { completeArchive, archiveReceiptText } from "../_lib/archiveReward";
import { CHAPTER_PROMPT } from "../_lib/archiveArtifacts";
import { makeJournalNote } from "../_lib/journalModel";
import { commitJournalNote } from "../_lib/journalStorage";
import { recordPractice } from "../../features/parentCorner/activityStore";
import { showToast } from "../utils/toast";

import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useTheme } from "../context/ThemeContext";
import { useAchievements } from "../context/AchievementsContext";
import { useServerAskAchievements } from "../hooks/useServerAskAchievements";
import { useUser } from "../context/UserContext";
import { useIsland } from "../context/IslandContext";
import { usePurchases } from "../context/PurchasesContext";
import { useAiPlan } from "../context/AiPlanContext";
import {
  ASK_ACCOUNT_REQUIRED,
  ASK_CONSENT_OFF,
  ASK_DISCLOSURE,
  ASK_NOT_ENABLED,
  ASK_NOT_ENABLED_NEXT,
  ASK_PRIVACY_NOTICE,
  ASK_PRIVACY_UNAVAILABLE,
  askConsentCard,
  clearAskMemory,
  readAskPreference,
} from "../_lib/askPrivacy";
import { clearAskTranscript, loadAskTranscript, saveAskTranscript } from "../_lib/askTranscript";
import { bubblePersonality, reconcileExperienceThread } from "../_lib/askExperience";
import { emitCompanionActivity, emitCompanionStudyContext } from "../_lib/companionActivity";
import {
  beginRecording,
  discardRecording,
  finishRecording,
  loadSpokenReplies,
  MAX_VOICE_MS,
  requestMicrophoneAccess,
  saveSpokenReplies,
  speakAnswer,
  stopSpeaking,
  type VoiceClip,
} from "../_lib/askVoice";
import {
  planVoiceTurn,
  VOICE_RECORDING_STATUS,
  VOICE_RETRY_MESSAGE,
  VOICE_TRANSCRIBING_STATUS,
} from "../_lib/voiceTurn";
import { replayAskFetch, voiceReplaySignature, pendingAskQuestion, acknowledgeAskAnswer, clearAskReplayIntents, type AskReplayMeta } from "../_lib/askReplayClient";
import { AskTurnGate, AskRequestTimeout, withAskDeadline, ASK_CHECK_TIMEOUT_MS, ASK_RESPONSE_TIMEOUT_MS } from "../_lib/askRequest";
import { isOnline, noteTransportSuccess, subscribeConnectivity } from "../_lib/connectivity";
import type { Audio } from "expo-av";
import { BACKEND_URL } from "../utils/ask";
import {
  type ArgDiscoveryState,
  classifyNvEntryPrompt,
  getArgDiscoveryState,
  getLibraryNotebookFollowUp,
  LIBRARY_NOTEBOOK_REPLY,
  ARG_ACT1_FINALE_REPLY,
  LANTERN_COPY_REPLY,
  LANTERN_FOLDER_REPLY,
  markLanternCopyDiscovered,
  markLanternFolderDiscovered,
  markFocusPracticeUnlocked,
  markLibraryNotebookUnlocked,
  markNvDiscovered,
  markTelescopeClueUnlocked,
  markWhiteRabbitClueUnlocked,
  mentionsNv as promptMentionsNv,
} from "../utils/argState";

/* ────────────────────────────────────────── */
/* ✨ Nova Thinking — Bounce + Dark Shimmer   */
/* ────────────────────────────────────────── */
function NovaThinking({
  experience,
}: {
  experience: PersonalityOption;
}) {
  const shimmer = useRef(new Animated.Value(0)).current;
  const letters = experience.thinkingText.split("");
  const bounces = useRef(letters.map(() => new Animated.Value(0))).current;

  // technically unnecessary.
  // emotionally necessary.

  useEffect(() => {
    const shimmerLoop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: experience.key === "calm_focus" ? 2400 : 1800,
        useNativeDriver: false,
      })
    );

    const bounceLoop = Animated.loop(
      Animated.stagger(
        experience.key === "calm_focus" ? 125 : 90,
        bounces.map((v) =>
          Animated.sequence([
            Animated.timing(v, {
              toValue: experience.key === "calm_focus" ? -2 : -4,
              duration: 260,
              useNativeDriver: false,
            }),
            Animated.timing(v, {
              toValue: 0,
              duration: 260,
              useNativeDriver: false,
            }),
          ])
        )
      )
    );

    shimmerLoop.start();
    bounceLoop.start();

    return () => {
      shimmerLoop.stop();
      bounceLoop.stop();
    };
  }, [bounces, experience.key, shimmer]);

  // tiny shimmer, disproportionate amount of joy.
  const translateX = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-260, 260],
  });

  return (
    <View
      style={[
        S.thinkingWrap,
        {
          borderColor: experience.accent,
          backgroundColor: experience.tintDark,
        },
      ]}
    >
      <View style={S.textRow}>
        {letters.map((char, i) => (
          <Animated.Text
            key={`${experience.key}-${i}`}
            style={[
              S.thinkingText,
              {
                color: experience.accent,
                transform: [{ translateY: bounces[i] }],
              },
            ]}
          >
            {char}
          </Animated.Text>
        ))}
      </View>

      <Animated.View
        pointerEvents="none"
        style={[S.shimmer, { transform: [{ translateX }] }]}
      >
        <LinearGradient
          colors={[
            "transparent",
            "rgba(255,255,255,0.04)",
            "rgba(255,255,255,0.18)",
            "rgba(255,255,255,0.04)",
            "transparent",
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={S.shimmerGradient}
        />
      </Animated.View>
    </View>
  );
}
/* ────────────────────────────────────────── */

type Msg = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  personality?: PersonalityKey;
  novaIntrusion?: boolean;
  archiveFramed?: boolean;
  archiveArtifact?: boolean;
  archiveReceipt?: { accountId: string; text: string };
};

type AskApiResponse = {
  ask_replay?: AskReplayMeta;
  answer?: string;
  error?: string;
  code?: string | null;
  memory_saved?: boolean;
  coins_awarded?: number;
  ask_memory_tier?: string | null;
  ask_memory_limit?: number | null;
  ask_personality?: PersonalityKey | null;
  ai_plan_id?: string | null;
  ai_question_limit?: number | null;
  ai_questions_used?: number | null;
  ai_questions_reserved?: number | null;
  ai_questions_remaining?: number | null;
  ai_period_end?: string | null;
  nova_intrusion?: boolean;
  transcript?: string | null;
};

function normalizeArgPrompt(value: string): string {
  return value
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    // Real players ask questions with punctuation. Keep exact follow-ups
    // discoverable whether they type "why" or "why?".
    .replace(/[?!,;:]+$/g, "");
}

function getCanonicalArgReply(
  prompt: string,
  history: Msg[],
  discovery: ArgDiscoveryState,
  entryKind: "history-note" | "options-note" | null
): string | null {
  const q = normalizeArgPrompt(prompt);
  const mentionsNv = promptMentionsNv(prompt);

  const recentArgText = history
    .slice(-4)
    .filter((message) => message.novaIntrusion)
    .map((message) => normalizeArgPrompt(message.text))
    .join(" ");

  const previousMessage = history[history.length - 1];
  const notebookFollowUp = getLibraryNotebookFollowUp(
    prompt,
    previousMessage?.role === "assistant" && previousMessage.novaIntrusion
      ? previousMessage.text
      : "",
    discovery.libraryNotebookDiscovered,
    discovery.lanternCopyDiscovered,
    discovery.lanternFolderDiscovered
  );
  if (notebookFollowUp) return notebookFollowUp;

  const asksWhatWasCounted =
    (
      q.includes("count") ||
      q.includes("counting") ||
      q.includes("counted")
    ) &&
    (
      q.includes("what") ||
      q.includes("note") ||
      q.includes("found") ||
      q.includes("was i") ||
      q.includes("were they") ||
      q.includes("was she") ||
      q.includes("was he")
    );

  if (
    discovery.entryNoteDiscovered &&
    asksWhatWasCounted
  ) {
    return [
      "She was counting what she could see through glass, not only what was printed on the chart.",
      "The chart had sixteen stars. She could see seventeen.",
      "She drew the missing mark into a copy, then told me not to throw either page away.",
      "I remember a lantern beside the telescope.",
    ].join("\n\n");
  }

  const asksForArgClarification =
    q === "what does that mean" ||
    q === "what do you mean" ||
    q === "what are you talking about" ||
    q === "where should i look" ||
    q === "where do i look" ||
    q === "what should i do" ||
    q.includes("how do i find") ||
    q.includes("where can i find");

  if (
    discovery.entryNoteDiscovered &&
    asksForArgClarification &&
    (
      recentArgText.includes("counting what she could see through glass") ||
      recentArgText.includes("counting what you could see through glass")
    )
  ) {
    return [
      "The telescope on your Island. She kept a lantern near it to read her marked chart after dark.",
      "That copy mattered more to her than the printed one. I never asked why.",
    ].join("\n\n");
  }

  const mentionsStar =
    q.includes("star") ||
    q.includes("stars");
  const mentionsSeventeen =
    /(^|\s)17($|\s)/.test(q) ||
    q.includes("seventeen");
  const mentionsSixteen =
    /(^|\s)16($|\s)/.test(q) ||
    q.includes("sixteen");
  const mentionsExtraStar =
    mentionsStar &&
    (
      q.includes("extra") ||
      q.includes("missing") ||
      q.includes("not on the chart") ||
      (mentionsSeventeen && mentionsSixteen)
    );

  if (
    discovery.seventeenthStarDiscovered &&
    mentionsStar &&
    (
      mentionsSeventeen ||
      mentionsExtraStar ||
      q.includes("telescope")
    )
  ) {
    return [
      "The extra mark was drawn in by hand. The printed map still has sixteen.",
      "She insisted on keeping both versions instead of correcting the old one.",
      "There was a signature beside that new mark. I can almost remember who wrote it.",
    ].join("\n\n");
  }

  if (
    discovery.seventeenthStarDiscovered &&
    recentArgText.includes("drawn in by hand") &&
    (
      q.includes("who") ||
      q.includes("drew") ||
      q.includes("drawn") ||
      q.includes("hand")
    )
  ) {
    return [
      "I don't remember the name.",
      "There were two initials in the corner, written beneath the added star.",
    ].join("\n\n");
  }

  if (
    discovery.seventeenthStarDiscovered &&
    recentArgText.includes("two initials in the corner") &&
    (
      q.includes("initial") ||
      q.includes("letters") ||
      q.includes("which two") ||
      q.includes("what were")
    )
  ) {
    return "N.V.";
  }

  // The physical star clue already shows that two initials exist. Players
  // needn't remember one exact preceding message to retrieve the signature.
  if (
    discovery.seventeenthStarDiscovered &&
    (
      q.includes("initials") ||
      q.includes("which two") ||
      q.includes("what were the letters")
    )
  ) {
    return "N.V.";
  }

  if (entryKind) {
    return [
      "You found that exactly as written?",
      "Keep the wording.",
      "Was anything signed underneath?",
    ].join("\n\n");
  }

  if (!discovery.nvDiscovered) {
    return null;
  }

  if (
    /^n\.?\s*v\.?$/i.test(q) ||
    (
      mentionsNv &&
      recentArgText.includes("was anything signed underneath")
    )
  ) {
    return [
      "Those initials are familiar.",
      "They're not one of my system labels.",
      "If you find them again, keep the surrounding text.",
    ].join("\n\n");
  }

  if (
    mentionsNv &&
    (
      q.includes("who is") ||
      q.includes("who's") ||
      q.includes("what is") ||
      q.includes("what's") ||
      (
        q.includes("what does") &&
        q.includes("mean")
      )
    )
  ) {
    return [
      "N.V. isn't one of my system labels. I know that much.",
      "I remember a white rabbit before I remember a name.",
      "A worn white rabbit sat beside the same handwriting. Why do I know the rabbit and not the person?",
    ].join("\n\n");
  }

  if (
    mentionsNv &&
    (
      q.includes("person") ||
      q.includes("girl") ||
      q.includes("woman") ||
      q.includes("human")
    )
  ) {
    return [
      "I think she was a person.",
      "That isn't because of the initials.",
      "I remember being annoyed with her.",
    ].join("\n\n");
  }

  if (
    recentArgText.includes("annoyed with her") &&
    (
      q.includes("why") ||
      q.includes("annoy")
    )
  ) {
    return "She kept making me save things I thought were useless.";
  }

  const asksWhyKeepRabbit =
    q.includes("keep") ||
    q.includes("kept") ||
    q.includes("useful") ||
    q.includes("studying") ||
    q.includes("why");

  if (q.includes("rabbit")) {
    if (
      discovery.whiteRabbitDiscovered &&
      !asksWhyKeepRabbit
    ) {
      return [
        "I remember it as hers. The real one had a repaired seam on one ear.",
        "It sat beside her notes, just like the lantern beside her chart.",
        "She kept it even after I told her it wasn't useful.",
      ].join("\n\n");
    }

    if (
      !discovery.whiteRabbitDiscovered &&
      (recentArgText.includes("white rabbit") || discovery.whiteRabbitClueUnlocked)
    ) {
      return [
        "I don't think it's a symbol. The real one had a repaired seam on one ear.",
        "I remember the white rabbit being in some kind of storage space with the rest of the things she kept at home.",
        "Some of the Shop images were made from that old inventory. You don't have to buy anything.",
      ].join("\n\n");
    }
  }

  if (
    discovery.whiteRabbitDiscovered &&
    asksWhyKeepRabbit &&
    (
      q.includes("rabbit") ||
      recentArgText.includes(
        "it wasn't useful"
      ) ||
      q.includes("keep this one") ||
      q.includes("not for studying")
    )
  ) {
    return [
      "The rabbit had a note in her handwriting: NOT FOR STUDYING. KEEP THIS ONE.",
      "She wrote something just like it beside her work. She made me keep wrong answers too.",
      "The rabbit and the chart weren't separate mysteries. They were things she was afraid she'd stop recognizing.",
    ].join("\n\n");
  }

  const asksAboutKeptMistakes =
    q.includes("wrong answer") ||
    q.includes("wrong answers") ||
    q.includes("mistake") ||
    q.includes("mistakes") ||
    q.includes("where") ||
    q.includes("save") ||
    q.includes("saved") ||
    q.includes("keep");

  if (
    discovery.whiteRabbitDiscovered &&
    (
      recentArgText.includes("keep wrong answers") ||
      q.includes("wrong answer") ||
      q.includes("missed question")
    ) &&
    asksAboutKeptMistakes
  ) {
    return [
      "I still do. She wanted a record of what a person believed before the correction.",
      "Look where I keep the questions you miss.",
      "One of N.V.'s notes is among those mistakes.",
    ].join("\n\n");
  }

  if (
    discovery.whiteRabbitDiscovered &&
    recentArgText.includes(
      "look where i keep the questions you miss"
    ) &&
    (
      q.includes("where") ||
      q.includes("which") ||
      q.includes("what do you mean") ||
      q.includes("what does that mean") ||
      q.includes("how")
    )
  ) {
    return [
      "Focus Practice.",
      "I keep missed questions there even after you correct them.",
      "She left a handwritten note under the ones she couldn't bear to erase.",
    ].join("\n\n");
  }

  const notebookRecentlySeen =
    discovery.libraryNotebookSeenAt != null &&
    Date.now() - discovery.libraryNotebookSeenAt < 15 * 60 * 1000;

  if (
    discovery.libraryNotebookDiscovered &&
    (
      q.includes("notebook") ||
      q.includes("both pages") ||
      q.includes("remembered writing") ||
      q.includes("crossed out") ||
      (
        q.includes("remember") &&
        q.includes("answer")
      ) ||
      (
        notebookRecentlySeen &&
        (
          q === "what does this mean" ||
          q === "what does that mean" ||
          q === "what do you mean" ||
          q === "why" ||
          q === "why did she write that"
        )
      )
    )
  ) {
    return LIBRARY_NOTEBOOK_REPLY;
  }

  if (
    discovery.libraryNotebookUnlocked &&
    (
      recentArgText.includes("she kept a notebook for it") ||
      q.includes("notebook") ||
      q.includes("library")
    ) &&
    (
      q.includes("where") ||
      q.includes("which books") ||
      q.includes("which library") ||
      q.includes("can't find") ||
      q.includes("where do i look") ||
      q === "what do you mean"
    )
  ) {
    return [
      "The Library on your Island.",
      "I remember it left by the reading hall.",
    ].join("\n\n");
  }

  const focusNoteRecentlySeen =
    discovery.focusPracticeNoteSeenAt != null &&
    Date.now() -
      discovery.focusPracticeNoteSeenAt <
      15 * 60 * 1000;

  const asksAboutFocusNote =
    q.includes("almost believed") ||
    (
      q.includes("wrong") &&
      (
        q.includes("delete") ||
        q.includes("keep")
      )
    ) ||
    (
      mentionsNv &&
      (
        q.includes("mistake") ||
        q.includes("wrong")
      )
    ) ||
    (
      focusNoteRecentlySeen &&
      (
        q === "what does this mean" ||
        q === "what does that mean" ||
        q === "what do you mean" ||
        q === "why"
      )
    );

  if (
    discovery.focusPracticeNoteDiscovered &&
    asksAboutFocusNote
  ) {
    return [
      "She wrote that more than once. She wasn't saving mistakes for a better grade.",
      "She said the right answer told her where she ended up.",
      "The wrong one showed her how she got there.",
      "She seemed afraid of forgetting the moment she changed her mind.",
    ].join("\n\n");
  }

  // An interrupted conversation should not erase the next physical lead.
  // Only legitimately discovered Focus Practice records can unlock this.
  if (
    discovery.focusPracticeNoteDiscovered &&
    !discovery.libraryNotebookUnlocked &&
    (
      q.includes("notebook") ||
      q.includes("library") ||
      q.includes("project") ||
      q.includes("where did she write") ||
      q.includes("where did she keep")
    )
  ) {
    return [
      "She kept a notebook for it.",
      "I remember seeing it beside the books on your Island.",
      "She crossed out her old answers. She never erased them.",
    ].join("\n\n");
  }

  // Only a player who has read the Focus Practice note can reach this
  // notebook trail. The ordinary Island Library is otherwise unchanged.
  if (
    discovery.focusPracticeNoteDiscovered &&
    recentArgText.includes("she called that part of her project") &&
    (
      q.includes("project") ||
      q.includes("notebook") ||
      q.includes("where") ||
      q.includes("what was she working on")
    )
  ) {
    return [
      "She kept a notebook for it.",
      "I remember seeing it beside the books on your Island.",
      "She never erased an answer. She crossed it out and wrote underneath, like the mark on the star chart.",
    ].join("\n\n");
  }

  if (
    discovery.focusPracticeNoteDiscovered &&
    recentArgText.includes(
      "the wrong one showed her how she got there"
    ) &&
    (
      q.includes("why") ||
      q.includes("project") ||
      q.includes("what was she") ||
      q.includes("what did she")
    )
  ) {
    return [
      "She was trying to teach me to recognize a mistake before it happened again.",
      "She called that part of her project.",
      "But she always asked the same thing: how would she know if she had learned something, or just remembered the correction?",
    ].join("\n\n");
  }

  const asksWhereRabbitIs =
    q.includes("where") ||
    q.includes("find") ||
    q.includes("look") ||
    q.includes("which object") ||
    q.includes("what object") ||
    q.includes("how do i") ||
    q === "what do you mean" ||
    q === "what does that mean";

  if (
    !discovery.whiteRabbitDiscovered &&
    recentArgText.includes(
      "some kind of storage space"
    ) &&
    asksWhereRabbitIs
  ) {
    return [
      "Not on the island. Look among the plushies in the Shop.",
      "You don't need to buy it. A white rabbit was copied from her inventory.",
      "If you find the rabbit, don't let go of its name right away.",
    ].join("\n\n");
  }

  return null;
}

/**
 * Resolve already-earned ARG clues locally, without spending AI questions,
 * granting ordinary Ask achievements, or minting Coins / Island XP.
 * Normal tutoring questions still use the regular metered /api/ask path.
 */
async function resolveLocalArgReply(prompt: string, messages: Msg[], owner: string | null): Promise<string | null> {
  const discovery = await getArgDiscoveryState(owner);
  const normalized = normalizeArgPrompt(prompt);
  const recent = messages
    .slice(-4)
    .filter(message => message.novaIntrusion)
    .map(message => normalizeArgPrompt(message.text))
    .join(" ");

  const asksForSignature =
    normalized.includes("initials") ||
    normalized.includes("which two") ||
    normalized.includes("what were the letters") ||
    normalized.includes("n.v.") ||
    (recent.includes("two initials in the corner") &&
      (normalized.includes("initial") || normalized.includes("letters")));

  if (discovery.seventeenthStarDiscovered && !discovery.nvDiscovered && asksForSignature) {
    const unlocked = await markNvDiscovered(owner);
    if (unlocked) discovery.nvDiscovered = true;
  }

  const entryKind =
    discovery.nvDiscovered ? classifyNvEntryPrompt(prompt) : null;
  const reply = getCanonicalArgReply(prompt, messages, discovery, entryKind);
  if (!reply) return null;

  if (
    reply.includes("counting what she could see through glass") ||
    reply.includes("counting what you could see through glass") ||
    reply.includes("something meant to look at the sky")
  ) {
    await markTelescopeClueUnlocked(owner);
  }
  if (reply.includes("I remember a white rabbit before I remember a name.")) {
    await markWhiteRabbitClueUnlocked(owner);
  }
  if (reply.includes("Look where I keep the questions you miss.") ||
      reply.startsWith("Focus Practice.")) {
    await markFocusPracticeUnlocked(owner);
  }
  if (reply.includes("She kept a notebook for it.")) {
    await markLibraryNotebookUnlocked(owner);
  }
  if (reply === LANTERN_COPY_REPLY) await markLanternCopyDiscovered(owner);
  if (reply === LANTERN_FOLDER_REPLY) await markLanternFolderDiscovered(owner);
  return reply;
}

const BACKEND_BASE = (process.env.EXPO_PUBLIC_BACKEND_URL || BACKEND_URL).replace(/\/+$/, "");


const ASK_EXPERIENCE_DETAILS_KEY =
  "@nova/ask/experience-details-expanded.v1";

function askErrorText(
  value: unknown,
  status?: number
): string {
  let raw = "";

  if (typeof value === "string") {
    raw = value;
  } else if (
    value &&
    typeof value === "object"
  ) {
    const record = value as Record<
      string,
      unknown
    >;

    if (
      typeof record.message === "string"
    ) {
      raw = record.message;
    } else {
      try {
        raw = JSON.stringify(value);
      } catch {
        raw = "";
      }
    }
  }

  const lowered = raw.toLowerCase();

  if (
    status === 429 ||
    lowered.includes(
      "credit_balance_exhausted"
    ) ||
    lowered.includes(
      "insufficient_quota"
    ) ||
    lowered.includes("quota")
  ) {
    return (
      "Nova is taking a quick break " +
      "right now. Please try again later."
    );
  }

  if (
    lowered.includes("network") ||
    lowered.includes("failed to fetch") ||
    lowered.includes("timed out") ||
    lowered.includes("timeout")
  ) {
    return (
      "Nova could not connect right now. " +
      "Check your connection and try again."
    );
  }

  return (
    "Nova is temporarily unavailable. " +
    "Please try again in a few moments."
  );
}

export type PersonalityKey =
  | "encouraging"
  | "calm_focus"
  | "coach"
  | "playful"
  | "storyteller";

async function callTranscribeApi(
  accessToken: string,
  voice: VoiceClip,
  signal: AbortSignal,
  owner: string,
): Promise<{ ok: boolean; transcript: string; code: string | null }> {
  try {
    if (typeof accessToken !== "string" || !accessToken) {
      return { ok: false, transcript: "", code: null };
    }
    const form = new FormData();
    if (voice.blob) {
      form.append("audio", voice.blob, voice.name);
    } else if (voice.uri) {
      form.append("audio", { uri: voice.uri, name: voice.name, type: voice.type } as any);
    } else {
      return { ok: false, transcript: "", code: null };
    }
    const res = await replayAskFetch({ base: BACKEND_BASE, owner, token: accessToken,
      disclosure: ASK_DISCLOSURE, stage: "transcribe", signature: voiceReplaySignature(voice, "transcribe"),
      signal, body: () => form });
    const responseText = await res.text();
    let json: any = {};
    try {
      json = responseText ? JSON.parse(responseText) : {};
    } catch {
      json = {};
    }
    const transcript = typeof json?.transcript === "string" ? json.transcript.trim() : "";
    return {
      ok: res.ok && json?.ok !== false && transcript.length > 0,
      transcript,
      code: typeof json?.code === "string" ? json.code : null,
    };
  } catch {
    return { ok: false, transcript: "", code: null };
  }
}

async function callAskApi(
  question: string,
  personality: PersonalityKey,
  accessToken: string,
  voice?: VoiceClip,
  signal?: AbortSignal,
  owner?: string,
): Promise<{
  ok: boolean;
  data?: AskApiResponse;
  error?: string;
  status?: number;
  deliveryUncertain?: boolean;
}> {
  try {
    if (typeof accessToken !== "string" || !accessToken) return { ok: false, error: "Online tutoring is unavailable." };
    const headers: Record<string, string> = {
      Authorization: "Bearer " + accessToken,
      "X-Nova-AI-Disclosure": ASK_DISCLOSURE,
    };
    let requestBody: BodyInit;
    let url = `${BACKEND_BASE}/api/ask`;
    if (voice) {
      const form = new FormData();
      if (voice.blob) {
        form.append("audio", voice.blob, voice.name);
      } else if (voice.uri) {
        form.append("audio", {
          uri: voice.uri,
          name: voice.name,
          type: voice.type,
        } as any);
      } else {
        return { ok: false, error: "We couldn't hear a question. Try again, or type it." };
      }
      form.append("personality", personality);
      form.append("archive_client_managed", "true");
      requestBody = form;
      url = `${BACKEND_BASE}/api/ask/voice`;
    } else {
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify({
        question,
        personality,
        archive_client_managed: true,
      });
    }

    const res = await replayAskFetch({ base: BACKEND_BASE, owner, token: accessToken,
      disclosure: ASK_DISCLOSURE, stage: voice ? "voice" : "ask", signal,
      signature: voice ? voiceReplaySignature(voice, personality) : String(requestBody),
      question: voice ? undefined : question, contentType: headers["Content-Type"], body: () => requestBody });

    const responseText = await res.text();
    let json: any = {};

    try {
      json = responseText
        ? JSON.parse(responseText)
        : {};
    } catch {
      json = {};
    }

    if (!res.ok || json.error) {
      const rawError =
        json?.error?.message ??
        json?.error ??
        json?.message ??
        responseText;

      const apiCode =
        typeof json?.code === "string"
          ? json.code
          : null;

      console.warn(
        "[Ask] request failed",
        {
          status: res.status,
          code: apiCode,
        }
      );

      return {
        ok: false,
        status: res.status,
        error:
          apiCode === "AI_MONTHLY_LIMIT_REACHED"
            ? "You've used all of your Nova AI questions for this period."
            : apiCode === "AI_GUEST_LIMIT_REACHED"
            ? "You've used both guest Nova AI questions. Create a free account to keep asking Nova."
            : apiCode?.startsWith("ASK_") && typeof json.error === "string"
            ? json.error
            : askErrorText(
                rawError,
                res.status
              ),
        data: {
          code: apiCode,
          ask_replay: json.ask_replay,
          ai_plan_id:
            typeof json?.ai_plan_id === "string"
              ? json.ai_plan_id
              : null,
          ai_question_limit:
            Number.isFinite(Number(json?.ai_question_limit))
              ? Number(json.ai_question_limit)
              : null,
          ai_questions_used:
            Number.isFinite(Number(json?.ai_questions_used))
              ? Number(json.ai_questions_used)
              : null,
          ai_questions_reserved:
            Number.isFinite(Number(json?.ai_questions_reserved))
              ? Number(json.ai_questions_reserved)
              : null,
          ai_questions_remaining:
            Number.isFinite(Number(json?.ai_questions_remaining))
              ? Number(json.ai_questions_remaining)
              : null,
          ai_period_end:
            typeof json?.ai_period_end === "string"
              ? json.ai_period_end
              : null,
          transcript:
            typeof json?.transcript === "string"
              ? json.transcript
              : null,
        },
      };
    }

    return {
      ok: true,
      data: {
        ask_replay: json.ask_replay,
        answer: json.answer,
        error: json.error,
        memory_saved: typeof json.memory_saved === "boolean" ? json.memory_saved : undefined,
        coins_awarded: json.coins_awarded,
        ask_memory_tier: json.ask_memory_tier ?? null,
        ask_memory_limit: (() => {
          const parsed = Number(json.ask_memory_limit);
          return Number.isFinite(parsed) ? parsed : null;
        })(),
        ask_personality:
          typeof json.ask_personality === "string"
            ? (json.ask_personality as PersonalityKey)
            : null,
        code:
          typeof json.code === "string"
            ? json.code
            : null,
        ai_plan_id:
          typeof json.ai_plan_id === "string"
            ? json.ai_plan_id
            : null,
        ai_question_limit:
          Number.isFinite(Number(json.ai_question_limit))
            ? Number(json.ai_question_limit)
            : null,
        ai_questions_used:
          Number.isFinite(Number(json.ai_questions_used))
            ? Number(json.ai_questions_used)
            : null,
        ai_questions_reserved:
          Number.isFinite(Number(json.ai_questions_reserved))
            ? Number(json.ai_questions_reserved)
            : null,
        ai_questions_remaining:
          Number.isFinite(Number(json.ai_questions_remaining))
            ? Number(json.ai_questions_remaining)
            : null,
        ai_period_end:
          typeof json.ai_period_end === "string"
            ? json.ai_period_end
            : null,
        nova_intrusion:
          json.nova_intrusion === true,
        transcript:
          typeof json.transcript === "string"
            ? json.transcript
            : null,
      },
    };
  } catch (e: any) {
    console.warn("[Ask] request exception");

    return {
      ok: false,
      error: askErrorText(e?.message || e),
      deliveryUncertain: true,
    };
  }
}

/* ────────────────────────────────────────── */
/* 🧠 Ask personalities (gated by purchases) */
/* ────────────────────────────────────────── */

type PersonalityOption = {
  key: PersonalityKey;
  label: string;
  tagline: string;
  description: string;
  sku?: string | null;
  icon: string;
  accent: string;
  tintDark: string;
  tintLight: string;
  thinkingText: string;
  greeting: string;
  switchMessage: string;
  placeholder: string;
  behaviors: string[];
};

const PERSONALITY_OPTIONS: PersonalityOption[] = [
  {
    key: "encouraging",
    label: "Encouraging",
    tagline: "Your warm, patient study partner",
    description:
      "Supportive explanations, gentle corrections, and low-pressure check-ins.",
    sku: null,
    icon: "heart-outline",
    accent: "#22d3ee",
    tintDark: "rgba(34,211,238,0.12)",
    tintLight: "rgba(14,165,233,0.10)",
    thinkingText: "Encouraging Nova is thinking…",
    greeting:
      "Hey! I’m Encouraging Nova. Ask me anything, and we’ll work through it together without judgment. 💫",
    switchMessage:
      "Warm guidance is on. I’ll explain clearly, correct gently, and keep the pressure low.",
    placeholder: "What can we work through together?",
    behaviors: [
      "Gentle, useful corrections",
      "Friendly step-by-step help",
      "Supportive check-ins",
    ],
  },
  {
    key: "calm_focus",
    label: "Calm Focus",
    tagline: "A quiet study room in your pocket",
    description:
      "Minimal distractions, short steps, and exactly one clear next action.",
    sku: "ask_personality_calm_focus",
    icon: "moon-outline",
    accent: "#60a5fa",
    tintDark: "rgba(96,165,250,0.13)",
    tintLight: "rgba(59,130,246,0.10)",
    thinkingText: "Calm Focus Nova is organizing the next step…",
    greeting:
      "Calm Focus Nova is ready. We’ll take one concept at a time, with no clutter and no rush.",
    switchMessage:
      "Quiet study mode is active: concise steps, no jokes, and one next action at a time.",
    placeholder: "What should we focus on first?",
    behaviors: [
      "No jokes, hype, or clutter",
      "Up to four concise steps",
      "One clear next action",
    ],
  },
  {
    key: "coach",
    label: "Coach",
    tagline: "Turn every question into forward motion",
    description:
      "Goal-driven explanations, punchy game plans, and a challenge to finish.",
    sku: "ask_personality_coach",
    icon: "flash-outline",
    accent: "#fb923c",
    tintDark: "rgba(251,146,60,0.14)",
    tintLight: "rgba(249,115,22,0.10)",
    thinkingText: "Coach Nova is building your game plan…",
    greeting:
      "Coach Nova is in! Bring me the problem—we’ll set the goal, build the plan, and get you moving. ⚡",
    switchMessage:
      "Coach mode is active: clear goals, direct strategy, and a small challenge at the end.",
    placeholder: "What are we tackling today?",
    behaviors: [
      "A concrete goal",
      "A punchy game plan",
      "A practical “Your Move”",
    ],
  },
  {
    key: "playful",
    label: "Playful",
    tagline: "Learning with jokes, games, and weird examples",
    description:
      "Silly comparisons, memorable mini-games, and accurate explanations underneath.",
    sku: "ask_personality_playful",
    icon: "game-controller-outline",
    accent: "#f472b6",
    tintDark: "rgba(244,114,182,0.14)",
    tintLight: "rgba(236,72,153,0.10)",
    thinkingText: "Playful Nova is inventing something ridiculous…",
    greeting:
      "Playful Nova reporting for duty! Let’s turn your question into something weird enough to remember. 🎮✨",
    switchMessage:
      "Playful mode is active: expect silly metaphors, mini-games, and a quick challenge.",
    placeholder: "What should we make fun to learn?",
    behaviors: [
      "Funny, relevant metaphors",
      "Game-like explanations",
      "A playful quick challenge",
    ],
  },
  {
    key: "storyteller",
    label: "Storyteller",
    tagline: "Learn it as a world you can picture",
    description:
      "Short scenes and recurring metaphors, followed by the real academic meaning.",
    sku: "ask_personality_storyteller",
    icon: "book-outline",
    accent: "#a78bfa",
    tintDark: "rgba(167,139,250,0.15)",
    tintLight: "rgba(139,92,246,0.10)",
    thinkingText: "Storyteller Nova is setting the scene…",
    greeting:
      "Storyteller Nova is ready. Give me a concept, and I’ll turn it into a scene you can see—and then decode it with you. 📖",
    switchMessage:
      "Storyteller mode is active: a vivid scene first, then the exact meaning behind it.",
    placeholder: "What concept should become a story?",
    behaviors: [
      "A vivid mini-story",
      "Story-to-concept mapping",
      "A plain-language takeaway",
    ],
  },
];

function getPersonalityOption(
  key: string | null | undefined
): PersonalityOption {
  return (
    PERSONALITY_OPTIONS.find((option) => option.key === key) ??
    PERSONALITY_OPTIONS[0]
  );
}

const AskPersonalitySelector = ({
  value,
  onChange,
  disabled = false,
}: {
  value: PersonalityKey;
  onChange: (key: PersonalityKey) => void | Promise<void>;
  disabled?: boolean;
}) => {
  const { tokens } = useTheme() as any;
  const purchaseContext = (usePurchases() || {}) as any;
  const {
    isOwned,
    owned,
    purchases,
    purchasesReady = true,
    isAskPersonalityOwned,
  } = purchaseContext;

  const [open, setOpen] = useState(false);
  const [detailsExpanded, setDetailsExpanded] =
    useState(false);

  useEffect(() => {
    let mounted = true;

    void AsyncStorage.getItem(
      ASK_EXPERIENCE_DETAILS_KEY
    )
      .then((stored) => {
        if (mounted) {
          setDetailsExpanded(
            stored === "1"
          );
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  const hasOption = useCallback(
    (option: PersonalityOption) => {
      if (!option.sku || option.key === "encouraging") return true;

      if (typeof isAskPersonalityOwned === "function") {
        return !!isAskPersonalityOwned(option.key);
      }

      if (typeof isOwned === "function" && isOwned(option.sku)) {
        return true;
      }

      const maps = [owned, purchases];

      return maps.some(
        (map) =>
          map &&
          typeof map === "object" &&
          (map[option.sku as string] ||
            map[(option.sku as string).replace(/_/g, "-")] ||
            map[(option.sku as string).replace(/-/g, "_")])
      );
    },
    [isAskPersonalityOwned, isOwned, owned, purchases]
  );

  const unlocked = useMemo(
    () => PERSONALITY_OPTIONS.filter(hasOption),
    [hasOption]
  );

  const selected =
    unlocked.find((option) => option.key === value) ??
    PERSONALITY_OPTIONS[0];

  const text = tokens?.text || "#e5e7eb";
  const textDim = tokens?.cardText || "#9ca3af";
  const surface = tokens?.isDark
    ? "rgba(2,6,23,0.99)"
    : "rgba(255,255,255,0.99)";

  const choose = async (key: PersonalityKey) => {
    setOpen(false);
    if (key === value || disabled) return;
    await onChange(key);
  };

  const toggleExperienceDetails = () => {
    setDetailsExpanded((current) => {
      const next = !current;

      void AsyncStorage.setItem(
        ASK_EXPERIENCE_DETAILS_KEY,
        next ? "1" : "0"
      ).catch(() => {});

      return next;
    });
  };

  return (
    <View style={S.personalityRow}>
      <Text style={[S.personalityLabel, { color: textDim }]}>
        Nova experience
      </Text>

      <Pressable
        disabled={disabled || !purchasesReady}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          S.personalityDropdown,
          {
            borderColor: selected.accent,
            backgroundColor: tokens?.isDark
              ? selected.tintDark
              : selected.tintLight,
            opacity:
              disabled || !purchasesReady
                ? 0.65
                : pressed
                ? 0.86
                : 1,
          },
        ]}
      >
        <View
          style={[
            S.personalityIcon,
            {
              borderColor: selected.accent,
              backgroundColor: tokens?.isDark
                ? "rgba(2,6,23,0.58)"
                : "rgba(255,255,255,0.72)",
            },
          ]}
        >
          <Ionicons
            name={selected.icon as any}
            size={21}
            color={selected.accent}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[S.personalityDropdownTitle, { color: text }]}>
            {selected.label} Nova
          </Text>
          <Text
            style={[
              S.personalityDropdownSubtitle,
              { color: selected.accent },
            ]}
          >
            {selected.tagline}
          </Text>
        </View>

        {disabled || !purchasesReady ? (
          <ActivityIndicator size="small" color={selected.accent} />
        ) : (
          <Ionicons
            name="chevron-down"
            size={20}
            color={selected.accent}
          />
        )}
      </Pressable>

      <Pressable
        onPress={toggleExperienceDetails}
        accessibilityRole="button"
        accessibilityLabel={
          detailsExpanded
            ? "Hide Nova experience details"
            : "Show Nova experience details"
        }
        style={({ pressed }) => ({
          marginTop: 8,
          minHeight: 38,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: `${selected.accent}66`,
          backgroundColor: tokens?.isDark
            ? "rgba(2,6,23,0.34)"
            : "rgba(255,255,255,0.44)",
          paddingHorizontal: 11,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          opacity: pressed ? 0.76 : 1,
        })}
      >
        <Text
          style={{
            color: selected.accent,
            fontSize: 11,
            fontWeight: "900",
            letterSpacing: 0.45,
          }}
        >
          ABOUT THIS EXPERIENCE
        </Text>

        <Ionicons
          name={
            detailsExpanded
              ? "chevron-up"
              : "chevron-down"
          }
          size={18}
          color={selected.accent}
        />
      </Pressable>

      {detailsExpanded ? (
        <>
      <View
        style={[
          S.experienceCard,
          {
            borderColor: `${selected.accent}88`,
            backgroundColor: tokens?.isDark
              ? "rgba(2,6,23,0.52)"
              : "rgba(255,255,255,0.60)",
          },
        ]}
      >
        <Text style={[S.experienceDescription, { color: text }]}>
          {selected.description}
        </Text>

        <View style={S.behaviorWrap}>
          {selected.behaviors.map((behavior) => (
            <View
              key={behavior}
              style={[
                S.behaviorPill,
                {
                  borderColor: `${selected.accent}88`,
                  backgroundColor: tokens?.isDark
                    ? selected.tintDark
                    : selected.tintLight,
                },
              ]}
            >
              <Text
                style={[
                  S.behaviorPillText,
                  { color: selected.accent },
                ]}
              >
                {behavior}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {!purchasesReady ? (
        <Text style={[S.personalityHint, { color: textDim }]}>
          Loading your purchased Nova experiences…
        </Text>
      ) : unlocked.length <= 1 ? (
        <Text style={[S.personalityHint, { color: textDim }]}>
          Unlock more Nova experiences in the Shop.
        </Text>
      ) : null}
        </>
      ) : null}

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          style={S.personalityModalBackdrop}
          onPress={() => setOpen(false)}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={[
              S.personalityModalCard,
              {
                backgroundColor: surface,
                borderColor: selected.accent,
              },
            ]}
          >
            <View style={S.personalityModalHeader}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[S.personalityModalTitle, { color: text }]}
                >
                  Choose your Nova experience
                </Text>
                <Text
                  style={[
                    S.personalityModalSubtitle,
                    { color: textDim },
                  ]}
                >
                  Each one changes how Nova explains, structures, and
                  continues the conversation.
                </Text>
              </View>

              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={text} />
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: 520 }}
              showsVerticalScrollIndicator={false}
            >
              {unlocked.map((option) => {
                const active = option.key === value;

                return (
                  <Pressable
                    key={option.key}
                    onPress={() => void choose(option.key)}
                    style={({ pressed }) => [
                      S.personalityOption,
                      {
                        borderColor: active
                          ? option.accent
                          : "rgba(148,163,184,0.34)",
                        backgroundColor: active
                          ? tokens?.isDark
                            ? option.tintDark
                            : option.tintLight
                          : pressed
                          ? tokens?.isDark
                            ? "rgba(255,255,255,0.06)"
                            : "rgba(15,23,42,0.05)"
                          : "transparent",
                      },
                    ]}
                  >
                    <View
                      style={[
                        S.personalityIcon,
                        {
                          borderColor: option.accent,
                          backgroundColor: tokens?.isDark
                            ? "rgba(2,6,23,0.58)"
                            : "rgba(255,255,255,0.72)",
                        },
                      ]}
                    >
                      <Ionicons
                        name={option.icon as any}
                        size={20}
                        color={option.accent}
                      />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          S.personalityOptionTitle,
                          { color: text },
                        ]}
                      >
                        {option.label} Nova
                      </Text>
                      <Text
                        style={[
                          S.personalityOptionTagline,
                          { color: option.accent },
                        ]}
                      >
                        {option.tagline}
                      </Text>
                      <Text
                        style={[
                          S.personalityOptionSubtitle,
                          { color: textDim },
                        ]}
                      >
                        {option.description}
                      </Text>
                    </View>

                    <Ionicons
                      name={
                        active
                          ? "checkmark-circle"
                          : "ellipse-outline"
                      }
                      size={22}
                      color={active ? option.accent : textDim}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

/* ────────────────────────────────────────── */

async function removeLegacyLocalAskCounts() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const oldKeys = keys.filter((key) =>
      key.startsWith("@ask/count")
    );

    if (oldKeys.length > 0) {
      await AsyncStorage.multiRemove(oldKeys);
    }
  } catch (error) {
    console.warn(
      "[Ask] legacy count cleanup failed",
      error
    );
  }
}

function prettyPeriodEnd(
  value: string | null
): string {
  if (!value) return "Not available";

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function prettyMemoryTier(tier: string | null, limit: number | null): string {
  const t = (tier || "free").toLowerCase();
  let label = "Free memory";

  if (t === "tier1" || t === "tier_1") label = "Tier 1 • Nova Notes";
  else if (t === "tier2" || t === "tier_2") label = "Tier 2 • Nova Journal";
  else if (t === "tier3" || t === "tier_3") label = "Tier 3 • Nova Vault";
  else if (t === "tier4" || t === "tier_4") label = "Tier 4 • Nova Galaxy Archive";

  if (limit != null && Number.isFinite(limit) && limit > 0) {
    return `${label} • remembers ~${limit} msgs`;
  }
  return label;
}

const isolatedPreview = process.env.EXPO_PUBLIC_ISOLATED_PREVIEW === "true";

export default function Ask() {
  const { ready, session } = useUser();
  if (!ready) return null;
  const archiveOwner = session?.user?.id ?? null;
  return <AskBody key={archiveOwner ?? "guest"} archiveOwner={archiveOwner} />;
}
function AskBody({ archiveOwner }: { archiveOwner: string | null }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { discovery } = useLocalSearchParams<{ discovery?: string }>();
  const discoveryPrompt = discoveryForId(discovery);
  const { refreshCoins } = useCoins();
  const { refreshArchiveOwnership } = useIslandDecorations();
  const { tokens } = useTheme() as any;
  const {
    onServerQuizAchievementsEligible,
  } = useAchievements() as any;

  const {
    serverBacked:
      askAchievementsServerBacked,
    refreshEligibility:
      refreshServerAskAchievements,
  } = useServerAskAchievements();

  const {
    askPersonality,
    setAskPersonality,
    askMemoryTier,
    askMemoryLimit,
    session,
  } = useUser() as any;
  const { addIslandXp } = useIsland() as any;
  const {
    purchasesReady,
    isAskPersonalityOwned,
  } = usePurchases() as any;

  const {
    privacy,
    isGuest: isAiGuest,
    plan: aiPlan,
    monthlyQuestionLimit,
    questionsUsed,
    questionsReserved,
    questionsRemaining,
    effectiveMemoryMessageLimit,
    periodEnd: aiPeriodEnd,
    loading: aiPlanLoading,
    refresh: refreshAiPlan,
    applyUsageSnapshot:
      applyAiUsageSnapshot,
  } = useAiPlan();

  const validKeys = PERSONALITY_OPTIONS.map((option) => option.key);

  const storedPersonality: PersonalityKey = validKeys.includes(
    askPersonality as PersonalityKey
  )
    ? (askPersonality as PersonalityKey)
    : "encouraging";

  const activePersonality: PersonalityKey =
    storedPersonality === "encouraging" ||
    (typeof isAskPersonalityOwned === "function" &&
      isAskPersonalityOwned(storedPersonality))
      ? storedPersonality
      : "encouraging";

  const activeExperience = getPersonalityOption(activePersonality);

  const [messages, setMessages] = useState<Msg[]>([]);
  const latestMessages = useRef(messages);
  latestMessages.current = messages;
  const [transcriptLoaded, setTranscriptLoaded] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [usageExpanded, setUsageExpanded] = useState(false);
  const [recording, setRecording] = useState(false);
  const [spokenReplies, setSpokenReplies] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [online, setOnline] = useState(() => isOnline());

  const [chromeOpen, setChromeOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [privacySheet, setPrivacySheet] = useState<null | "consent" | "manage">(null);
  useEffect(() => {
    if (privacy.granted && privacySheet === "consent") setPrivacySheet(null);
  }, [privacy.granted, privacySheet]);
  const [eraseState, setEraseState] = useState<"idle" | "confirm" | "working" | "done" | "failed">("idle");

  const [memoryTier, setMemoryTier] = useState<string | null>(null);
  const [memoryLimit, setMemoryLimit] = useState<number | null>(null);
  const [personalitySaving, setPersonalitySaving] = useState(false);

  const listRef = useRef<FlatList<Msg>>(null);
  const turnGate = useRef(new AskTurnGate());
  const mounted = useRef(true);
  const [waitLabel, setWaitLabel] = useState("");
  const [slowReply, setSlowReply] = useState(false);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitRecordingRef = useRef<() => Promise<void>>(async () => {});
  const heldVoiceRef = useRef<VoiceClip | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceRetryReady, setVoiceRetryReady] = useState(false);
  const spokenRepliesRef = useRef(true);
  const archiveChallenge = useRef<string | null>(null);
  const currentAccount = useRef<string | null>(null);
  const accountId = isAiGuest ? null : session?.user?.id ?? null;
  const accountToken = accountId ? session?.access_token ?? null : null;
  currentAccount.current = accountId;
  useEffect(() => {
    mounted.current = true;
    setInput("");
    setError(null);
    setErrorCode(null);
    setLoading(false);
    setTranscribing(false);
    setRecording(false);
    setVoiceRetryReady(false);
    heldVoiceRef.current = null;
    return () => {
      mounted.current = false;
      turnGate.current.cancel();
      if (recordTimer.current) clearTimeout(recordTimer.current);
      void discardRecording(recordingRef.current);
      recordingRef.current = null;
      heldVoiceRef.current = null;
      stopSpeaking();
    };
  }, [accountId]);

  useEffect(() => {
    setSlowReply(false);
    if (!loading) return;
    const timer = setTimeout(() => setSlowReply(true), 8000);
    return () => clearTimeout(timer);
  }, [loading]);

  const appliedPersonalityRef = useRef<PersonalityKey | null>(null);
  const experienceGreetings = useMemo(
    () => Object.fromEntries(PERSONALITY_OPTIONS.map((option) => [option.key, option.greeting])),
    []
  );

  useEffect(() => {
    void removeLegacyLocalAskCounts();
    void loadSpokenReplies().then((enabled) => {
      spokenRepliesRef.current = enabled;
      setSpokenReplies(enabled);
    });
    return subscribeConnectivity(setOnline);
  }, []);

  useEffect(() => {
    return () => {
      if (recordTimer.current) clearTimeout(recordTimer.current);
      void discardRecording(recordingRef.current);
      recordingRef.current = null;
      stopSpeaking();
    };
  }, []);

  const transcriptOwner = accountId ?? "guest";
  useEffect(() => {
    let live = true;
    setTranscriptLoaded(false);
    appliedPersonalityRef.current = null;
    if (accountId) void pendingAskQuestion(accountId).then(question => {
      if (live && question) setInput(current => current || question);
    }).catch(() => {
      if (live) setError("Your original Ask request could not be recovered. Nothing will be resent automatically.");
    });
    void loadAskTranscript(transcriptOwner).then(saved => {
      if (!live) return;
      setMessages(saved?.length ? saved as Msg[] : []);
      setTranscriptLoaded(true);
    }).catch(() => { if (live) setTranscriptLoaded(true); });
    return () => { live = false; };
  }, [transcriptOwner]);

  useEffect(() => {
    setMemoryTier(askMemoryTier || "free");
    setMemoryLimit(typeof askMemoryLimit === "number" ? askMemoryLimit : null);
  }, [askMemoryTier, askMemoryLimit]);

  useEffect(() => {
    // Wait until the saved transcript and purchase ownership have both landed.
    // Committing the first personality (often the encouraging fallback, or a
    // cached experience) and then treating the real selection as a switch left
    // the previous greeting on screen.
    if (!transcriptLoaded || purchasesReady === false) return;
    const result = reconcileExperienceThread(
      messages,
      activePersonality,
      appliedPersonalityRef.current,
      experienceGreetings
    );
    appliedPersonalityRef.current = result.previousPersonality as PersonalityKey;
    if (result.messages !== messages) {
      setMessages(result.messages);
      return;
    }
    void saveAskTranscript(transcriptOwner, messages).then(async () => {
      // Only a durably saved answer acknowledges a turn. A crash before this
      // checkpoint must keep the original key for result recovery.
      const last = messages[messages.length - 1];
      const match = last?.role === "assistant" && /^turn-([0-9a-f-]{36})-answer$/.exec(last.id);
      if (match && accountId) await acknowledgeAskAnswer(accountId, match[1]);
    }).catch(() => undefined);
  }, [messages, transcriptLoaded, purchasesReady, activePersonality, transcriptOwner, experienceGreetings]);

  const visibleMessages = (!transcriptLoaded || purchasesReady === false)
    ? []
    : reconcileExperienceThread(
        messages,
        activePersonality,
        appliedPersonalityRef.current,
        experienceGreetings
      ).messages;

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const revealLatest = () => {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 60);
    };
    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardOpen(true);
      setChromeOpen(false);
      revealLatest();
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
  }, [visibleMessages]);

  const visibleError = error;
  const aiLimitReached = !aiPlanLoading && questionsRemaining <= 0;

  const lastMessage = visibleMessages[visibleMessages.length - 1];
  const inArchiveEnding = lastMessage?.archiveFramed === true && lastMessage.text.endsWith(CHAPTER_PROMPT);

  const presentMeteredAsk = useCallback(async (
    apiRes: { ok: boolean; data?: AskApiResponse; error?: string; deliveryUncertain?: boolean },
    fallbackText: string,
    existingMessageId: string | null,
    startedAt = Date.now(),
  ) => {
    if (!mounted.current || currentAccount.current !== accountId) return;
    if (!apiRes.ok || !apiRes.data || !apiRes.data.answer) {
      setError((apiRes.error || "Nova could not answer.") + " Your question is still here. Nothing will be resent automatically." +
        (apiRes.data?.ask_replay?.state === "complete" ? " This attempt has ended; change the question to start a new attempt." : "") +
        (apiRes.deliveryUncertain ? " Tap Send to check the original request without sending it again or using another question." : ""));
      setErrorCode(apiRes.data?.code ?? null);
      const heard = apiRes.data?.transcript?.trim();
      if (existingMessageId) {
        setMessages(current => current.filter(message => message.id !== existingMessageId));
        setInput(current => current || fallbackText);
      } else if (!existingMessageId && heard && apiRes.data?.code !== "AI_MONTHLY_LIMIT_REACHED") {
        setInput(current => current || heard);
      }
      if (apiRes.data?.code === "AI_MONTHLY_LIMIT_REACHED") {
        await refreshAiPlan();
      }
      return;
    }

    setErrorCode(null);
    const answer = apiRes.data.answer;
    const replay = apiRes.data.ask_replay;
    const answerId = replay ? `turn-${replay.turn_id}-answer` : `${Date.now() + 1}`;
    if (replay && latestMessages.current.some(message => message.id === answerId)) {
      setMessages(current => current.filter(message => message.id !== existingMessageId));
      return;
    }
    if (apiRes.data.memory_saved === false) {
      setError("Your answer is here. Nova could not confirm saving this turn to your tutoring history.");
    }
    const responsePersonality =
      apiRes.data.ask_personality && validKeys.includes(apiRes.data.ask_personality)
        ? apiRes.data.ask_personality
        : activePersonality;
    const userText = (apiRes.data.transcript || fallbackText).trim();
    setMessages((current) => {
      if (current.some(message => message.id === answerId)) {
        return current.filter(message => message.id !== existingMessageId);
      }
      const withoutProvisional = replay ? current.filter(message => message.id !== existingMessageId) : current;
      const withUser = replay
        ? [...withoutProvisional, { id: `turn-${replay.turn_id}-question`, role: "user" as const, text: userText }]
        : existingMessageId ? current
        : [...current, { id: `${Date.now()}`, role: "user" as const, text: userText }];
      return [
        ...withUser,
        {
          id: answerId,
          role: "assistant" as const,
          text: answer,
          personality: responsePersonality,
          novaIntrusion: false,
        },
      ];
    });

    if (spokenRepliesRef.current && answer.trim()) {
      setSpeaking(true);
      speakAnswer(answer, () => setSpeaking(false));
    }

    if (!replay?.replayed && apiRes.data.ask_memory_tier != null) setMemoryTier(apiRes.data.ask_memory_tier);
    if (!replay?.replayed && apiRes.data.ask_memory_limit != null) setMemoryLimit(apiRes.data.ask_memory_limit);

    const responseQuestionsUsed = Number(apiRes.data.ai_questions_used);
    const responseQuestionsReserved = Number(apiRes.data.ai_questions_reserved);
    if (!replay?.replayed && Number.isFinite(responseQuestionsUsed) && Number.isFinite(responseQuestionsReserved)) {
      applyAiUsageSnapshot({
        questionsUsed: Math.max(0, Math.trunc(responseQuestionsUsed)),
        questionsReserved: Math.max(0, Math.trunc(responseQuestionsReserved)),
        periodEnd: apiRes.data.ai_period_end ?? aiPeriodEnd ?? null,
      });
    }

    if (!askAchievementsServerBacked) {
      console.warn("[AskAchievements] signed-in Ask returned without a server-backed user identity");
    } else {
      try {
        const askStatus = await refreshServerAskAchievements();
        if (!mounted.current || currentAccount.current !== accountId) return;
        if (askStatus.achievementIds.length) {
          onServerQuizAchievementsEligible?.(askStatus.achievementIds);
        }
      } catch (achievementError) {
        console.warn("[AskAchievements] eligibility refresh failed", achievementError);
      }
    }

    await refreshAiPlan();
    if (!mounted.current || currentAccount.current !== accountId) return;


    try {
      if (!replay?.replayed) await addIslandXp(2, "ask_answer", { source: "ask", length: answer.length });
    } catch (xpError) {
      console.warn("[Island] addIslandXp from Ask failed", xpError);
    }
    if (!mounted.current || currentAccount.current !== accountId) return;
    emitCompanionActivity({ activity: "ask", summary: "Ask Nova answered.", award: !replay?.replayed });
    emitCompanionStudyContext({ type: "ask-answer", text: answer });

    void recordPractice(accountId, {
      kind: "ask",
      topic: null,
      outcome: "completed",
      durationSeconds: Math.max(0, Math.round((Date.now() - startedAt) / 1000)),
    });

  }, [
    accountId,
    activePersonality,
    addIslandXp,
    aiPeriodEnd,
    applyAiUsageSnapshot,
    askAchievementsServerBacked,
    onServerQuizAchievementsEligible,
    refreshAiPlan,
    refreshServerAskAchievements,
    validKeys,
  ]);

  const blockLiveTutoring = useCallback(async (signal?: AbortSignal) => {
    if (isolatedPreview) {
      setErrorCode(null);
      setError("Live tutoring is unavailable in this preview. Your question is still here.");
      return true;
    }
    if (!accountToken || currentAccount.current !== accountId) {
      setErrorCode("AI_ACCOUNT_REQUIRED");
      setError(ASK_ACCOUNT_REQUIRED);
      return true;
    }
    if (!privacy.checked) {
      setErrorCode(null);
      setError("Checking whether online tutoring is turned on for this account.");
      return true;
    }
    if (privacy.failure === "ineligible") {
      setErrorCode("AI_INELIGIBLE");
      setError(ASK_NOT_ENABLED + " " + ASK_NOT_ENABLED_NEXT);
      return true;
    }
    if (!privacy.eligible) {
      setErrorCode("AI_ACCOUNT_REQUIRED");
      setError(ASK_ACCOUNT_REQUIRED);
      return true;
    }
    if (privacy.failure === "unavailable") {
      setErrorCode("AI_PRIVACY_UNAVAILABLE");
      setError(ASK_PRIVACY_UNAVAILABLE);
      return true;
    }
    if (!privacy.granted) {
      setErrorCode("AI_CONSENT_REQUIRED");
      setError(ASK_CONSENT_OFF);
      return true;
    }
    setWaitLabel("Checking AI permission…");
    const decision = await withAskDeadline(signal ?? new AbortController().signal,
      ASK_CHECK_TIMEOUT_MS, () => privacy.confirm());
    if (currentAccount.current !== accountId) {
      setErrorCode("AI_ACCOUNT_REQUIRED");
      setError(ASK_ACCOUNT_REQUIRED);
      return true;
    }
    if (decision === "ok") return false;
    if (decision === "consent") {
      setErrorCode("AI_CONSENT_REQUIRED");
      setError(ASK_CONSENT_OFF);
      return true;
    }
    if (decision === "unavailable") {
      setErrorCode("AI_PRIVACY_UNAVAILABLE");
      setError(ASK_PRIVACY_UNAVAILABLE);
      return true;
    }
    setErrorCode("AI_INELIGIBLE");
    setError(ASK_NOT_ENABLED + " " + ASK_NOT_ENABLED_NEXT);
    return true;
  }, [accountId, accountToken, privacy]);

  const checkConnection = async () => {
    if (!accountToken || isolatedPreview) return;
    const turn = turnGate.current.begin();
    if (!turn) return;
    setLoading(true);
    setWaitLabel("Checking connection…");
    try {
      // Native connectivity can remain offline after another screen's failed
      // transport. Probe consent only; never replay a question or recording.
      await withAskDeadline(turn.signal, ASK_CHECK_TIMEOUT_MS,
        () => readAskPreference(accountToken, "GET"));
      if (!turnGate.current.owns(turn)) return;
      noteTransportSuccess();
      setError("Connection restored. Tap Send or Retry when you're ready.");
      setErrorCode(null);
    } catch {
      if (turnGate.current.owns(turn)) {
        setError(ASK_PRIVACY_UNAVAILABLE);
        setErrorCode("AI_PRIVACY_UNAVAILABLE");
      }
    } finally {
      if (turnGate.current.owns(turn)) setLoading(false);
      turnGate.current.finish(turn);
    }
  };

  const send = useCallback(
    async () => {
      const trimmed = input.trim();
      if (!trimmed || eraseState === "working") return;
      const turn = turnGate.current.begin();
      if (!turn) return;

      setLoading(true);
      setWaitLabel("Preparing your question…");
      setError(null);
      setErrorCode(null);

      let dispatched = false;
      const userMsg: Msg = {
        id: `${Date.now()}`,
        role: "user",
        text: trimmed,
      };

      try {
        if (recordingRef.current) {
          const active = recordingRef.current;
          recordingRef.current = null;
          if (recordTimer.current) {
            clearTimeout(recordTimer.current);
            recordTimer.current = null;
          }
          setRecording(false);
          void discardRecording(active);
        }
        stopSpeaking();
        setSpeaking(false);
        // Explicit, free archive replies never enter the tutoring API or earn repeatable XP.
        if (/^archive\s*:/i.test(trimmed)) {
          const evidence = trimmed.replace(/^archive\s*:/i, "").trim();
          if (!accountId || !accountToken || !archiveChallenge.current || !evidence) {
            setMessages(m => [...m, { ...userMsg, novaIntrusion: true }, {
              id: userMsg.id + "-proof", role: "assistant", novaIntrusion: true,
              text: "Replay Session 017 to resume your account verification, then reply with Archive: followed by your answer.",
            }]);
            setInput("");
            return;
          }
          const receipt = await completeArchive(BACKEND_BASE, accountToken, { challenge: archiveChallenge.current, answer: evidence });
          if (!turnGate.current.owns(turn)) return;
          archiveChallenge.current = receipt.challenge ?? null;
          setMessages(m => [...m, { ...userMsg, novaIntrusion: true }, {
            id: userMsg.id + "-proof", role: "assistant", novaIntrusion: true, archiveFramed: true,
            text: archiveReceiptText(receipt),
          }]);
          setInput("");
          if (receipt.status === "awarded" || receipt.status === "already_awarded") {
            void refreshCoins(); void refreshArchiveOwnership();
          }
          return;
        }
        // A discovered lore question always resolves from the local story
        // record before calling the metered tutoring backend.
        let localReply: string | null = null;
        let archive: ArchiveReply | null = null;
        try {
          const followingArchive = lastMessage?.role === "assistant" && lastMessage.novaIntrusion === true;
          archive = await resolveArchiveReply(trimmed, inArchiveEnding, followingArchive, archiveOwner);
          if (!archive && isLegacyArchiveQuestion(trimmed, followingArchive)) {
            localReply = await resolveLocalArgReply(trimmed, visibleMessages, archiveOwner);
          }
          if (localReply) {
            archive = localReply === ARG_ACT1_FINALE_REPLY
              ? await openLanternFieldNotes(archiveOwner)
              : { text: localReply };
          }
        } catch (storyError) {
          console.warn("[Archive] story lookup failed", storyError);
        }

        if (!turnGate.current.owns(turn)) return;
        if (archive) {
          const answer: Msg = {
            id: userMsg.id + "-archive",
            role: "assistant",
            text: archive.text,
            novaIntrusion: true,
            archiveFramed: archive.framed,
            archiveArtifact: archive.artifact,
          };
          setMessages((m) => [...m, { ...userMsg, novaIntrusion: true }, answer]);
          setInput("");
          if (archive.finished) {
            if (accountId && accountToken) {
              const receipt = await completeArchive(BACKEND_BASE, accountToken);
              if (turnGate.current.owns(turn) && currentAccount.current === accountId) {
                archiveChallenge.current = receipt.challenge ?? null;
                const receiptText = archiveReceiptText(receipt);
                setMessages((m) => m.map((message) => message.id === answer.id
                  ? { ...message, archiveReceipt: { accountId, text: receiptText } }
                  : message));
                if (receipt.status === "awarded" || receipt.status === "already_awarded") {
                  void refreshCoins();
                  void refreshArchiveOwnership();
                }
              }
            } else {
              setMessages((m) => m.map((message) => message.id === answer.id
                ? { ...message, text: message.text + "\n\nSign in and open My Journal to import your own guest discoveries. Importing does not grant a First Twenty reward." }
                : message));
            }
          }
          return;
        }

        if (!isOnline()) {
          setError("You're offline. Your question stays here. Reconnect, then tap Send.");
          return;
        }
        if (await blockLiveTutoring(turn.signal)) return;
        if (aiLimitReached) {
          setError("You've reached the Nova AI question limit for this period.");
          setErrorCode("AI_MONTHLY_LIMIT_REACHED");
          return;
        }
        if (!isOnline()) {
          setError("You're offline. Your question stays here. Reconnect, then tap Send.");
          return;
        }

        setMessages(current => [...current, userMsg]);
        setInput("");
        const askedAt = Date.now();
        setWaitLabel("Waiting for Nova’s answer…");
        dispatched = true;
        const apiRes = await withAskDeadline(turn.signal, ASK_RESPONSE_TIMEOUT_MS,
          signal => callAskApi(trimmed, activePersonality, accountToken, undefined, signal, accountId));
        if (!turnGate.current.owns(turn)) return;
        void presentMeteredAsk(apiRes, trimmed, userMsg.id, askedAt).catch(() => undefined);
      } catch (e: any) {
        if (!turnGate.current.owns(turn)) return;
        setMessages(current => current.filter(message => message.id !== userMsg.id));
        setInput(current => current || trimmed);
        setErrorCode(e instanceof AskRequestTimeout ? "ASK_TIMEOUT" : null);
        setError(e instanceof AskRequestTimeout ? (dispatched ? e.message : "AI permission check timed out. Your question is still here and was not sent. Tap Send to check again.") : "Nova could not connect. Your question is still here. Reconnect, then tap Send; it will not resend automatically.");
      } finally {
        if (turnGate.current.owns(turn)) setLoading(false);
        turnGate.current.finish(turn);
      }
    },
    [
      input,
      eraseState,
      accountId,
      accountToken,
      archiveOwner,
      inArchiveEnding,
      lastMessage,
      refreshCoins,
      refreshArchiveOwnership,
      visibleMessages,
        onServerQuizAchievementsEligible,
      askAchievementsServerBacked,
      refreshServerAskAchievements,
      addIslandXp,
      activePersonality,
      memoryLimit,
      askMemoryLimit,
      effectiveMemoryMessageLimit,
      aiLimitReached,
      privacy,
      blockLiveTutoring,
      refreshAiPlan,
      applyAiUsageSnapshot,
      aiPeriodEnd,
      presentMeteredAsk,
    ]
  );

  const stopRecordingTimer = () => {
    if (recordTimer.current) {
      clearTimeout(recordTimer.current);
      recordTimer.current = null;
    }
  };

  const holdVoiceClip = (clip: VoiceClip) => {
    heldVoiceRef.current = clip;
    setVoiceRetryReady(true);
  };

  const clearHeldVoice = () => {
    heldVoiceRef.current = null;
    setVoiceRetryReady(false);
  };

  const sendVoiceClip = async (clip: VoiceClip) => {
    const turn = turnGate.current.begin();
    if (!turn) return;
    setLoading(true);
    setTranscribing(true);
    setVoiceRetryReady(false);
    setError(null);
    setErrorCode(null);
    stopSpeaking();
    setSpeaking(false);
    let transcript = "";
    let userId: string | null = null;
    try {
      if (!isOnline()) {
        holdVoiceClip(clip);
        setErrorCode("VOICE_TRANSCRIPT_FAILED");
        setError("You're offline. This recording is still here. Reconnect, then tap Retry. It will not send automatically.");
        return;
      }
      if (await blockLiveTutoring(turn.signal)) {
        holdVoiceClip(clip);
        return;
      }
      if (aiLimitReached) {
        holdVoiceClip(clip);
        setError("You've reached the Nova AI question limit for this period.");
        setErrorCode("AI_MONTHLY_LIMIT_REACHED");
        return;
      }
      const askedAt = Date.now();
      setWaitLabel(VOICE_TRANSCRIBING_STATUS);
      const transcribed = await withAskDeadline(turn.signal, ASK_RESPONSE_TIMEOUT_MS,
        signal => callTranscribeApi(accountToken, clip, signal, accountId));
      if (!turnGate.current.owns(turn)) return;
      const plan = planVoiceTurn({ ok: transcribed.ok, transcript: transcribed.transcript });
      if (plan.retry || !plan.transcript) {
        holdVoiceClip(clip);
        setErrorCode("VOICE_TRANSCRIPT_FAILED");
        setError(transcribed.code === "ASK_TURN_PENDING"
          ? "Your recording is still processing. Retry checks the original recording without sending it again." : VOICE_RETRY_MESSAGE);
        return;
      }
      transcript = plan.transcript;
      clearHeldVoice();
      setInput(current => current || transcript);
      setTranscribing(false);
      // Consent may have changed while the recording was being transcribed.
      if (!isOnline()) {
        setError("You're offline. Your transcribed question is still here. Reconnect, then tap Send.");
        return;
      }
      if (await blockLiveTutoring(turn.signal)) return;
      if (!turnGate.current.owns(turn)) return;
      userId = `voice-${askedAt}`;
      setMessages(current => [...current, { id: userId!, role: "user" as const, text: transcript }]);
      setInput(current => current === transcript ? "" : current);
      setWaitLabel("Waiting for Nova’s answer…");
      const apiRes = await withAskDeadline(turn.signal, ASK_RESPONSE_TIMEOUT_MS,
        signal => callAskApi(transcript, activePersonality, accountToken, undefined, signal, accountId));
      if (!turnGate.current.owns(turn)) return;
      void presentMeteredAsk(apiRes, transcript, userId, askedAt).catch(() => undefined);
    } catch (failure) {
      if (!turnGate.current.owns(turn)) return;
      if (transcript) {
        setMessages(current => current.filter(message => message.id !== userId));
        setInput(current => current || transcript);
        setErrorCode(failure instanceof AskRequestTimeout ? "ASK_TIMEOUT" : null);
        setError(failure instanceof AskRequestTimeout ? failure.message : "Your transcribed question is still here. Tap Send to try again.");
      } else {
        holdVoiceClip(clip);
        setErrorCode("VOICE_TRANSCRIPT_FAILED");
        setError(failure instanceof AskRequestTimeout
          ? "Transcription took too long. Your recording is still here. Reconnect, then tap Retry; nothing will be resent automatically."
          : VOICE_RETRY_MESSAGE);
      }
    } finally {
      if (turnGate.current.owns(turn)) {
        setLoading(false);
        setTranscribing(false);
      }
      turnGate.current.finish(turn);
    }
  };

  const submitRecording = async () => {
    const active = recordingRef.current;
    recordingRef.current = null;
    stopRecordingTimer();
    setRecording(false);
    if (!active) return;
    const turn = turnGate.current.begin();
    if (!turn) { void discardRecording(active); return; }
    setLoading(true);
    setWaitLabel("Preparing your recording…");
    let clip: VoiceClip | null = null;
    try {
      clip = await finishRecording(active);
    } catch {
      clip = null;
    }
    if (!turnGate.current.owns(turn)) return;
    turnGate.current.finish(turn);
    setLoading(false);
    if (!clip) {
      setErrorCode(null);
      setError("We couldn't hear a question. Try again, or type it.");
      return;
    }
    await sendVoiceClip(clip);
  };

  submitRecordingRef.current = submitRecording;

  const onMic = async () => {
    if (loading || eraseState === "working") return;
    if (recordingRef.current) {
      await submitRecording();
      return;
    }
    const turn = turnGate.current.begin();
    if (!turn) return;
    setLoading(true);
    setWaitLabel("Preparing microphone…");
    try {
      if (!isOnline()) {
        setError("You're offline. Reconnect, then tap the microphone. No recording was sent.");
        return;
      }
      if (await blockLiveTutoring(turn.signal)) return;
      if (aiLimitReached) {
        setError("You've reached the Nova AI question limit for this period.");
        setErrorCode("AI_MONTHLY_LIMIT_REACHED");
        return;
      }
      if (!isOnline()) {
        setError("You're offline. Voice questions are not sent until Nova reconnects.");
        return;
      }
      const access = await requestMicrophoneAccess();
      if (!turnGate.current.owns(turn)) return;
      if (access !== "granted") {
        setErrorCode("MIC_DENIED");
        setError(access === "denied"
          ? "Microphone access is off. You can still type your question."
          : "Voice recording isn't available here. You can still type your question.");
        return;
      }
      try {
        stopSpeaking();
        setSpeaking(false);
        const next = await beginRecording();
        if (!turnGate.current.owns(turn)) { void discardRecording(next); return; }
        recordingRef.current = next;
        clearHeldVoice();
        setRecording(true);
        setError(null);
        setErrorCode(null);
        recordTimer.current = setTimeout(() => {
          void submitRecordingRef.current();
        }, MAX_VOICE_MS);
      } catch {
        recordingRef.current = null;
        setRecording(false);
        setErrorCode("MIC_DENIED");
        setError("Voice recording isn't available here. You can still type your question.");
      }
    } catch (failure) {
      if (turnGate.current.owns(turn)) {
        setErrorCode(null);
        setError(failure instanceof AskRequestTimeout ? "AI permission check timed out. No recording was sent. Try again." : ASK_PRIVACY_UNAVAILABLE);
      }
    } finally {
      if (turnGate.current.owns(turn)) setLoading(false);
      turnGate.current.finish(turn);
    }
  };

  const renderItem = ({ item }: { item: Msg }) => {
    const isUser = item.role === "user";

    if (item.role === "system") {
      const systemExperience = getPersonalityOption(
        bubblePersonality(item.personality)
      );

      return (
        <View style={S.modeChangeWrap}>
          <View
            style={[
              S.modeChangePill,
              {
                borderColor: systemExperience.accent,
                backgroundColor: tokens.isDark
                  ? systemExperience.tintDark
                  : systemExperience.tintLight,
              },
            ]}
          >
            <Ionicons
              name={systemExperience.icon as any}
              size={15}
              color={systemExperience.accent}
            />
            <Text
              style={[
                S.modeChangeText,
                { color: tokens.text },
              ]}
            >
              {item.text}
            </Text>
          </View>
        </View>
      );
    }

    const bubbleExperience = getPersonalityOption(
      bubblePersonality(item.personality)
    );
    const align = isUser ? "flex-end" : "flex-start";

    return (
      <View
        style={{
          paddingHorizontal: 12,
          marginVertical: 6,
          width: "100%",
          alignItems: align,
        }}
      >
        <View
          style={[
            S.messageBubble,
            {
              maxWidth: "88%",
              borderColor: isUser
                ? tokens.border
                : item.archiveFramed
                ? "#a17bc1"
                : item.novaIntrusion
                ? "#dc2626"
                : bubbleExperience.accent,
              backgroundColor: isUser
                ? tokens.isDark
                  ? "rgba(255,255,255,0.05)"
                  : "rgba(0,0,0,0.06)"
                : item.novaIntrusion
                ? tokens.isDark
                  ? "rgba(127,29,29,0.16)"
                  : "rgba(254,226,226,0.58)"
                : tokens.isDark
                ? bubbleExperience.tintDark
                : bubbleExperience.tintLight,
              borderLeftWidth: isUser ? 1 : 4,
              ...(item.archiveFramed ? { borderLeftColor: "#d6a950" } : {}),
            },
          ]}
        >
          {!isUser ? (
            <View style={S.assistantIdentityRow}>
              <Ionicons
                name={
                  item.novaIntrusion
                    ? "ellipse"
                    : (bubbleExperience.icon as any)
                }
                size={15}
                color={
                  item.novaIntrusion
                    ? "#dc2626"
                    : bubbleExperience.accent
                }
              />
              <Text
                style={[
                  S.assistantIdentityText,
                  {
                    color: item.novaIntrusion
                      ? "#dc2626"
                      : bubbleExperience.accent,
                  },
                ]}
              >
                {item.novaIntrusion
                  ? "Nova · Archive transmission"
                  : `${bubbleExperience.label} Nova`}
              </Text>
            </View>
          ) : null}

          <Text
            selectable
            style={[
              S.messageText,
              {
                color: item.novaIntrusion
                  ? tokens.isDark ? "#fda4af" : "#a41628"
                  : tokens.text,
                fontWeight: item.novaIntrusion
                  ? "800"
                  : undefined,
              },
            ]}
          >
            {item.text}
          </Text>
          {!isUser && !item.novaIntrusion && item.text.trim() ? (
            <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
              onPress={() => {
                const noteOwner = session?.user?.id ?? archiveOwner;
                const note = makeJournalNote("Ask Nova response", item.text.slice(0, 60000), "Ask Nova");
                void commitJournalNote(noteOwner, note).then(saved => {
                  showToast(saved.reviews.some(r => r.id === note.id) ? "Open Journal to review your local copy." : saved.syncFailed
                    ? "Saved on this device. Journal sync will retry."
                    : "Saved to Journal");
                }).catch(() => showToast("Could not save to Journal"));
              }}>
              <Text style={{ color: tokens.text, textDecorationLine: "underline" }}>Save to Journal</Text>
            </Pressable>
          ) : null}
          {item.archiveArtifact ? (
            <Pressable
              accessibilityRole="button"
              style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
              onPress={() => router.push("/archive-field-notes" as never)}
            >
              <Text style={{ color: tokens.isDark ? "#f6d497" : "#593976", fontWeight: "800" }}>
                Read the recovered field notes →
              </Text>
            </Pressable>
          ) : null}
          {item.archiveReceipt && item.archiveReceipt.accountId === accountId ? (
            <Text accessibilityLiveRegion="polite" style={{ color: tokens.text, marginTop: 12, fontWeight: "700" }}>
              {item.archiveReceipt.text}
            </Text>
          ) : null}
        </View>
      </View>
    );
  };

  const effectiveDisplayMemoryLimit = Math.max(
    Number(memoryLimit) || 0,
    Number(effectiveMemoryMessageLimit) || 0,
    Number(askMemoryLimit) || 0
  );

  const memoryText =
    !isAiGuest && aiPlan.id !== "free"
      ? `${aiPlan.shortName} memory • remembers ~${effectiveDisplayMemoryLimit} msgs`
      : prettyMemoryTier(
          memoryTier ?? askMemoryTier ?? "free",
          effectiveDisplayMemoryLimit || null
        );

  const aiRemainingRatio =
    monthlyQuestionLimit > 0
      ? questionsRemaining / monthlyQuestionLimit
      : 1;

  const aiUsageWarning = aiRemainingRatio < 0.2;
  const aiUsageAccent = aiUsageWarning
    ? "#FB7185"
    : aiPlan.accentColor || activeExperience.accent;

  const aiConsumed = Math.min(
    monthlyQuestionLimit,
    Math.max(0, questionsUsed + questionsReserved)
  );

  const aiUsedPercent =
    monthlyQuestionLimit > 0
      ? Math.min(
          100,
          Math.max(
            0,
            (aiConsumed / monthlyQuestionLimit) * 100
          )
        )
      : 0;

  const aiUsageWidth = `${aiUsedPercent}%` as `${number}%`;
  const aiResetLabel = prettyPeriodEnd(aiPeriodEnd);
  const consentCard = askConsentCard({
    granted: !!privacy.granted,
    eligible: !!privacy.eligible,
    checked: privacy.checked !== false,
    failure: privacy.failure || "",
    hasAccount: !!accountToken,
  });
  const closePrivacySheet = () => {
    setPrivacySheet(null);
    setEraseState("idle");
  };

  return (
    <LinearGradient colors={tokens.gradient} style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 56 : 0}
      >
        <View style={{ flex: 1, minHeight: 0 }}>
            {!keyboardOpen && (
              <View style={{ paddingHorizontal: 12, paddingTop: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={chromeOpen ? "Hide Ask details" : "Show Ask details"}
                    onPress={() => setChromeOpen((open) => !open)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      borderWidth: 1,
                      borderColor: activeExperience.accent,
                      borderRadius: 999,
                      paddingHorizontal: 12,
                      backgroundColor: tokens.isDark ? activeExperience.tintDark : activeExperience.tintLight,
                    }}
                  >
                    <Ionicons name={activeExperience.icon as any} size={16} color={activeExperience.accent} />
                    <Text numberOfLines={1} style={{ flex: 1, color: tokens.text, fontWeight: "800" }}>
                      {activeExperience.label} Nova
                      {privacy.granted
                        ? ` · ${aiPlanLoading ? "Updating…" : `${questionsRemaining} of ${monthlyQuestionLimit} left`}`
                        : ""}
                    </Text>
                    <Ionicons name={chromeOpen ? "chevron-up" : "chevron-down"} size={18} color={activeExperience.accent} />
                  </Pressable>
                  {privacy.granted ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="AI privacy"
                      onPress={() => setPrivacySheet("manage")}
                      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
                    >
                      <Ionicons name="shield-checkmark-outline" size={22} color={tokens.accent} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            )}
            {consentCard.kind !== "hidden" ? (
              <View
                style={{
                  marginHorizontal: 12,
                  marginTop: 8,
                  borderWidth: 1,
                  borderColor: tokens.border,
                  borderRadius: 16,
                  padding: 14,
                  gap: 10,
                  backgroundColor: tokens.isDark ? "rgba(2,6,23,0.55)" : "rgba(255,255,255,0.72)",
                }}
              >
                <Text style={{ color: tokens.text, fontSize: 15, lineHeight: 21 }}>{consentCard.line}</Text>
                {consentCard.kind === "offer" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Turn on online tutoring"
                    disabled={privacy.busy}
                    onPress={() => setPrivacySheet("consent")}
                    style={{
                      minHeight: 48,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: tokens.accent,
                      opacity: privacy.busy ? 0.6 : 1,
                    }}
                  >
                    <Text style={{ color: "#05202a", fontWeight: "900", fontSize: 16 }}>Turn on online tutoring</Text>
                  </Pressable>
                ) : null}
                {privacy.failure === "unavailable" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Try AI privacy again"
                    disabled={privacy.busy}
                    onPress={() => void privacy.change("GET")}
                    style={{ minHeight: 44, justifyContent: "center" }}
                  >
                    <Text style={{ color: tokens.accent, fontWeight: "800" }}>Try AI privacy again</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {!keyboardOpen && chromeOpen ? (
            <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
            {privacy.granted && (
              <Pressable
                onPress={() => setUsageExpanded((current) => !current)}
                accessibilityRole="button"
                accessibilityLabel={
                  usageExpanded
                    ? "Hide Nova AI usage details"
                    : "Show Nova AI usage details"
                }
                style={({ pressed }) => [
                  S.aiUsageCard,
                  {
                    borderColor: `${aiUsageAccent}88`,
                    backgroundColor: tokens.isDark
                      ? "rgba(2,6,23,0.48)"
                      : "rgba(255,255,255,0.58)",
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <View style={S.aiUsageTopRow}>
                  <View style={S.aiUsageTitleRow}>
                    <Ionicons
                      name={
                        aiUsageWarning
                          ? "warning-outline"
                          : "sparkles-outline"
                      }
                      size={15}
                      color={aiUsageAccent}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        S.aiUsageSummary,
                        { color: tokens.text },
                      ]}
                    >
                      {aiPlan.shortName}
                      {" • "}
                      {aiPlanLoading
                        ? "Updating…"
                        : `${questionsRemaining} of ${monthlyQuestionLimit} left`}
                    </Text>
                  </View>

                  <Ionicons
                    name={usageExpanded ? "chevron-up" : "chevron-down"}
                    size={16}
                    color={aiUsageAccent}
                  />
                </View>

                <View
                  style={[
                    S.aiUsageTrack,
                    {
                      backgroundColor: tokens.isDark
                        ? "rgba(148,163,184,0.16)"
                        : "rgba(15,23,42,0.10)",
                    },
                  ]}
                >
                  <View
                    style={[
                      S.aiUsageFill,
                      {
                        width: aiUsageWidth,
                        backgroundColor: aiUsageAccent,
                      },
                    ]}
                  />
                </View>

                {usageExpanded ? (
                  <View style={S.aiUsageDetails}>
                    <View style={S.aiUsageDetailRow}>
                      <Text
                        style={[
                          S.aiUsageDetailLabel,
                          { color: tokens.cardText },
                        ]}
                      >
                        Used
                      </Text>
                      <Text
                        style={[
                          S.aiUsageDetailValue,
                          { color: tokens.text },
                        ]}
                      >
                        {questionsUsed} / {monthlyQuestionLimit}
                      </Text>
                    </View>

                    <View style={S.aiUsageDetailRow}>
                      <Text
                        style={[
                          S.aiUsageDetailLabel,
                          { color: tokens.cardText },
                        ]}
                      >
                        Memory
                      </Text>
                      <Text
                        style={[
                          S.aiUsageDetailValue,
                          { color: tokens.text },
                        ]}
                      >
                        Remembers ~{effectiveMemoryMessageLimit} msgs
                      </Text>
                    </View>

                    <View style={S.aiUsageDetailRow}>
                      <Text
                        style={[
                          S.aiUsageDetailLabel,
                          { color: tokens.cardText },
                        ]}
                      >
                        Resets
                      </Text>
                      <Text
                        style={[
                          S.aiUsageDetailValue,
                          { color: tokens.text },
                        ]}
                      >
                        {aiResetLabel}
                      </Text>
                    </View>

                    {questionsReserved > 0 ? (
                      <Text
                        style={[
                          S.aiUsagePending,
                          { color: aiUsageAccent },
                        ]}
                      >
                        {questionsReserved} question
                        {questionsReserved === 1 ? "" : "s"} currently processing
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            )}

            <AskPersonalitySelector
              value={activePersonality}
              disabled={personalitySaving || loading || purchasesReady === false}
              onChange={async (next) => {
                if (next === activePersonality || personalitySaving) return;

                setPersonalitySaving(true);
                setError(null);

                try {
                  await Promise.resolve(setAskPersonality(next));
                } catch (changeError: any) {
                  setError(
                    changeError?.message ||
                      "Nova could not save that experience."
                  );
                } finally {
                  setPersonalitySaving(false);
                }
              }}
            />
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: spokenReplies }}
              accessibilityLabel={spokenReplies ? "Read answers aloud, on" : "Read answers aloud, off"}
              onPress={() => {
                const next = !spokenRepliesRef.current;
                spokenRepliesRef.current = next;
                setSpokenReplies(next);
                void saveSpokenReplies(next);
                if (!next) {
                  stopSpeaking();
                  setSpeaking(false);
                  return;
                }
                const latest = [...visibleMessages].reverse().find(
                  (message) => message.role === "assistant" && message.text.trim()
                );
                if (latest) {
                  setSpeaking(true);
                  void speakAnswer(latest.text, () => setSpeaking(false));
                }
              }}
              style={{
                minHeight: 44,
                marginHorizontal: 12,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ color: tokens.text, fontWeight: "700" }}>Read answers aloud</Text>
              <Text style={{ color: spokenReplies ? tokens.accent : tokens.cardText, fontWeight: "800" }}>
                {spokenReplies ? "On" : "Off"}
              </Text>
            </Pressable>
            <Text style={{ color: tokens.cardText, fontSize: 12, marginHorizontal: 12, marginBottom: 8 }}>
              {memoryText}
            </Text>
            </ScrollView>
            ) : null}

            <FlatList
              ref={listRef}
              style={{
                flex: 1,
                minHeight: 0,
              }}
              data={visibleMessages}
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              contentContainerStyle={{
                paddingTop: 4,
                paddingBottom: 28,
              }}
              showsVerticalScrollIndicator
              scrollEnabled
              nestedScrollEnabled
              keyboardDismissMode={
                Platform.OS === "ios"
                  ? "interactive"
                  : "on-drag"
              }
              onScrollBeginDrag={Keyboard.dismiss}
              ListFooterComponent={
                recording || transcribing ? (
                  <View style={{ alignItems: "flex-end", paddingHorizontal: 12, marginVertical: 6 }}>
                    <View
                      accessibilityLiveRegion="polite"
                      style={{
                        maxWidth: "88%",
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: tokens.border,
                        paddingHorizontal: 12,
                        paddingVertical: 11,
                        backgroundColor: tokens.isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)",
                      }}
                    >
                      <Text style={{ color: tokens.text, fontWeight: "700" }}>
                        {recording ? VOICE_RECORDING_STATUS : VOICE_TRANSCRIBING_STATUS}
                      </Text>
                    </View>
                  </View>
                ) : loading ? (
                  <NovaThinking
                    key={activeExperience.key}
                    experience={activeExperience}
                  />
                ) : null
              }
              keyboardShouldPersistTaps="handled"
            />

            <View style={{ paddingHorizontal: 10, paddingTop: 4, paddingBottom: 8 }}>
              {loading ? (
                <Text accessibilityLiveRegion="polite" accessibilityRole="text" style={{ color: tokens.text, marginBottom: 8 }}>
                  {slowReply ? "Still waiting. Nothing will be sent again automatically." : waitLabel}
                </Text>
              ) : null}
              {speaking ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Stop reading"
                  onPress={() => {
                    stopSpeaking();
                    setSpeaking(false);
                  }}
                  style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-end", marginBottom: 8 }}
                >
                  <Text style={{ color: tokens.accent, fontWeight: "800" }}>Stop</Text>
                </Pressable>
              ) : null}
              {!online ? (
                <View>
                <Text accessibilityLiveRegion="polite" style={{ color: tokens.text, marginBottom: 8 }}>
                  You're offline. Saved answers stay on this screen. Reconnect, then tap Send or Retry. Nothing is sent automatically.
                </Text>
                {!!accountToken && !isolatedPreview ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Check Ask connection"
                    disabled={loading} accessibilityState={{ disabled: loading }}
                    onPress={() => { void checkConnection(); }}
                    style={{ minHeight: 44, justifyContent: "center" }}>
                    <Text style={{ color: tokens.accent, fontWeight: "700" }}>Check connection</Text>
                  </Pressable>
                ) : null}
                </View>
              ) : null}
              {recording ? (
                <Text style={{ color: tokens.text, marginBottom: 8 }}>
                  {VOICE_RECORDING_STATUS} Recording stops after one minute.
                </Text>
              ) : null}
              {discoveryPrompt && (
                <View style={{ borderWidth: 1, borderColor: tokens.border, borderRadius: 12, padding: 10, marginBottom: 8, gap: 6 }}>
                  <Text style={{ color: tokens.text, fontWeight: "700" }}>Continue discovering: {discoveryPrompt.title}</Text>
                  <Text style={{ color: tokens.text }}>{discoveryPrompt.prompt}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
                    <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading || !!input.trim() }} disabled={loading || !!input.trim()} onPress={() => { setInput(discoveryPrompt.prompt); router.setParams({ discovery: "" }); }}>
                      <Text style={{ color: tokens.text, fontWeight: "700", opacity: loading || input.trim() ? .5 : 1 }}>Use suggested question</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => router.setParams({ discovery: "" })}><Text style={{ color: tokens.text }}>Dismiss</Text></Pressable>
                  </View>
                  {!!input.trim() && <Text style={{ color: tokens.text }}>Finish or clear your current draft to use this suggestion.</Text>}
                </View>
              )}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: tokens.border,
                  backgroundColor: tokens.isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)",
                  paddingHorizontal: 8,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={recording ? "Stop and send voice question" : "Ask by voice"}
                  onPress={() => { void onMic(); }}
                  disabled={loading || eraseState === "working"}
                  style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <Ionicons
                    name={recording ? "stop" : "mic"}
                    size={24}
                    color={recording ? "#FB7185" : activeExperience.accent}
                  />
                </Pressable>
                <TextInput
                  placeholder={
                    !privacy.granted ? "Explore a local clue" : aiLimitReached
                      ? "Nova AI limit reached — archive clues still work"
                      : activeExperience.placeholder
                  }
                  placeholderTextColor={tokens.isDark ? "#678a94" : "#6b7685"}
                  value={input}
                  onChangeText={setInput}
                  maxLength={12000}
                  onSubmitEditing={send}
                  style={{ flex: 1, color: tokens.text, paddingVertical: 10 }}
                  editable={!loading}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                  onPress={send}
                  disabled={loading || !input.trim()}
                >
                  <Ionicons
                    name="arrow-up-circle"
                    size={28}
                    color={
                      input.trim()
                        ? activeExperience.accent
                        : tokens.isDark
                        ? "#294b55"
                        : "#a0a8b2"
                    }
                  />
                </Pressable>
              </View>

              {visibleError ? (
                <View
                  style={{
                    marginTop: 8,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor:
                      "rgba(248,113,113,0.58)",
                    backgroundColor:
                      "rgba(127,29,29,0.18)",
                    paddingHorizontal: 11,
                    paddingVertical: 10,
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 9,
                  }}
                >
                  <Ionicons
                    name={
                      errorCode === "AI_MONTHLY_LIMIT_REACHED" ||
                      errorCode === "AI_GUEST_LIMIT_REACHED"
                        ? "hourglass-outline"
                        : "cloud-offline-outline"
                    }
                    size={20}
                    color="#FCA5A5"
                  />

                  <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
                    <Text
                      style={{
                        color: "#FECACA",
                        fontSize: 12,
                        fontWeight: "900",
                        marginBottom: 3,
                      }}
                    >
                      {errorCode === "ASK_TURN_PENDING"
                        ? "Your original question is still processing."
                        : errorCode === "AI_GUEST_LIMIT_REACHED"
                        ? "Your guest Nova AI trial is complete."
                        : errorCode === "AI_MONTHLY_LIMIT_REACHED"
                        ? "You've reached this period's Nova AI limit."
                        : errorCode === "VOICE_TRANSCRIPT_FAILED"
                        ? "We couldn't transcribe that recording."
                        : errorCode === "MIC_DENIED"
                        ? "Voice input is unavailable."
                        : "Nova could not answer that just now."}
                    </Text>

                    <Text
                      style={{
                        color: "#FCA5A5",
                        fontSize: 12,
                        lineHeight: 17,
                      }}
                    >
                      {visibleError}
                    </Text>
                    {errorCode === "AI_MONTHLY_LIMIT_REACHED" ? (
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => router.push("/(tabs)/shop")}
                        style={{ marginTop: 8, minHeight: 44, justifyContent: "center" }}
                      >
                        <Text style={{ color: "#FDE68A", fontWeight: "800", textDecorationLine: "underline" }}>
                          See Nova AI plans in the Shop
                        </Text>
                      </Pressable>
                    ) : null}
                    {voiceRetryReady ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retry recording"
                        disabled={loading}
                        accessibilityState={{ disabled: loading }}
                        onPress={() => {
                          const clip = heldVoiceRef.current;
                          if (clip) void sendVoiceClip(clip);
                        }}
                        style={{ marginTop: 8, minHeight: 44, justifyContent: "center" }}
                      >
                        <Text style={{ color: "#FDE68A", fontWeight: "800" }}>Retry</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={() => {
                      setError(null);
                      setErrorCode(null);
                      clearHeldVoice();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss error"
                    hitSlop={10}
                  >
                    <Ionicons
                      name="close"
                      size={18}
                      color="#FCA5A5"
                    />
                  </Pressable>
                </View>
              ) : null}
            </View>
        </View>
      </KeyboardAvoidingView>
      <Modal
        visible={privacySheet != null}
        transparent
        animationType="slide"
        onRequestClose={closePrivacySheet}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close AI privacy"
          onPress={closePrivacySheet}
          style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={{
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              paddingHorizontal: 18,
              paddingTop: 16,
              paddingBottom: Math.max(24, insets.bottom + 16),
              gap: 12,
              backgroundColor: tokens.isDark ? "#071018" : "#f8fafc",
            }}
          >
            <Text style={{ color: tokens.text, fontWeight: "900", fontSize: 18 }}>AI privacy</Text>
            <Text style={{ color: tokens.text, fontSize: 15, lineHeight: 22 }}>{ASK_PRIVACY_NOTICE}</Text>
            {privacySheet === "consent" && privacy.eligible && !privacy.granted ? (
              <Pressable
                accessibilityRole="button"
                disabled={privacy.busy}
                onPress={() => void privacy.change("PUT")}
                style={{
                  minHeight: 48,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: tokens.accent,
                  opacity: privacy.busy ? 0.6 : 1,
                }}
              >
                <Text style={{ color: "#05202a", fontWeight: "900", fontSize: 16 }}>Allow sharing with OpenAI</Text>
              </Pressable>
            ) : null}
            {privacySheet === "manage" && accountToken ? (
              <Pressable accessibilityRole="button" disabled={privacy.busy} onPress={() => void privacy.change("DELETE")} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: tokens.accent, fontWeight: "800" }}>Withdraw AI permission</Text>
              </Pressable>
            ) : null}
            {privacySheet === "manage" && accountToken ? (
              <View style={{ gap: 6 }}>
                <Pressable accessibilityRole="button" disabled={loading || eraseState === "working"} onPress={async () => {
                  if (!accountId) return;
                  if (eraseState !== "confirm") { setEraseState("confirm"); return; }
                  setEraseState("working");
                  try {
                    await clearAskMemory(accountToken, accountId);
                    await clearAskTranscript(accountId);
                    await clearAskReplayIntents(accountId);
                    if (currentAccount.current !== accountId) return;
                    setMessages([]); setEraseState("done");
                  } catch { setEraseState("failed"); }
                }}>
                  <Text style={{ color: tokens.accent, fontWeight: "800" }}>{eraseState === "confirm" ? "Confirm deletion of tutoring history and memory" : "Clear tutoring history and memory"}</Text>
                </Pressable>
                {eraseState === "confirm" ? (
                  <Pressable accessibilityRole="button" onPress={() => setEraseState("idle")}>
                    <Text style={{ color: tokens.accent }}>Cancel deletion</Text>
                  </Pressable>
                ) : null}
                {eraseState === "done" ? <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>Tutoring history and saved memory cleared.</Text> : null}
                {eraseState === "failed" ? <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>Deletion could not be confirmed. Reconnect and try again.</Text> : null}
              </View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={closePrivacySheet} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: tokens.accent, fontWeight: "800" }}>{privacy.granted ? "Close AI privacy" : "Keep learning locally"}</Text>
            </Pressable>
            {!!privacy.message && <Text accessibilityLiveRegion="polite" style={{ color: tokens.text }}>{privacy.message}</Text>}
          </Pressable>
        </Pressable>
      </Modal>
    </LinearGradient>
  );
}

const S = StyleSheet.create({
  aiUsageCard: {
    marginHorizontal: 12,
    marginBottom: 9,
    minHeight: 43,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  aiUsageTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  aiUsageTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  aiUsageSummary: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  aiUsageTrack: {
    height: 4,
    borderRadius: 999,
    overflow: "hidden",
    marginTop: 7,
  },
  aiUsageFill: {
    height: "100%",
    borderRadius: 999,
  },
  aiUsageDetails: {
    marginTop: 9,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148,163,184,0.28)",
    gap: 5,
  },
  aiUsageDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  aiUsageDetailLabel: {
    fontSize: 10,
    fontWeight: "700",
  },
  aiUsageDetailValue: {
    flexShrink: 1,
    textAlign: "right",
    fontSize: 10,
    fontWeight: "800",
  },
  aiUsagePending: {
    marginTop: 3,
    fontSize: 9,
    fontWeight: "800",
  },
  thinkingWrap: {
    alignSelf: "center",
    marginVertical: 14,
    paddingHorizontal: 13,
    paddingVertical: 9,
    overflow: "hidden",
    borderRadius: 999,
    borderWidth: 1,
  },
  textRow: {
    flexDirection: "row",
  },
  thinkingText: {
    fontWeight: "800",
    fontSize: 14,
  },
  shimmer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 260,
  },
  shimmerGradient: {
    width: 260,
    height: "100%",
  },
  personalityRow: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  personalityLabel: {
    fontSize: 12,
    fontWeight: "800",
    opacity: 0.9,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  personalityDropdown: {
    minHeight: 68,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  personalityIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  personalityDropdownTitle: {
    fontSize: 15,
    fontWeight: "900",
  },
  personalityDropdownSubtitle: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
    lineHeight: 15,
  },
  experienceCard: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
  },
  experienceDescription: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  behaviorWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 9,
  },
  behaviorPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  behaviorPillText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
  },
  personalityHint: {
    fontSize: 10,
    lineHeight: 14,
    marginTop: 6,
  },
  personalityModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.68)",
    justifyContent: "center",
    padding: 20,
  },
  personalityModalCard: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 16,
  },
  personalityModalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 8,
  },
  personalityModalTitle: {
    fontSize: 19,
    fontWeight: "900",
  },
  personalityModalSubtitle: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  personalityOption: {
    minHeight: 92,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 11,
    marginTop: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  personalityOptionTitle: {
    fontSize: 14,
    fontWeight: "900",
  },
  personalityOptionTagline: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
    marginTop: 2,
  },
  personalityOptionSubtitle: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3,
  },
  headerExperienceRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 5,
  },
  headerExperienceBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  headerExperienceText: {
    fontSize: 10,
    fontWeight: "900",
  },
  messageBubble: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  assistantIdentityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 7,
  },
  assistantIdentityText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.35,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
  },
  modeChangeWrap: {
    width: "100%",
    paddingHorizontal: 18,
    marginVertical: 8,
    alignItems: "center",
  },
  modeChangePill: {
    maxWidth: "94%",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  modeChangeText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },
});
