export type ExperienceThreadMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  personality?: string;
};

/**
 * Label for a bubble that has already been shown.
 * Missing personalities stay on a stable default. They must not follow the
 * experience the user selects later, or older replies get relabeled.
 */
export function bubblePersonality(
  messagePersonality: string | null | undefined,
  fallback = "encouraging"
): string {
  return typeof messagePersonality === "string" && messagePersonality.trim()
    ? messagePersonality
    : fallback;
}

function greetingText(personality: string, greetings: Record<string, string>): string {
  return greetings[personality] ?? greetings.encouraging ?? "";
}

function introMessage<T extends ExperienceThreadMessage>(
  personality: string,
  text: string,
  id: string
): T {
  return { id, role: "assistant", text, personality } as T;
}

/**
 * Keep the visible intro aligned with the selected experience.
 *
 * A thread with no user messages is only an intro: replace it, including a
 * greeting restored from an older experience. A real conversation keeps every
 * earlier bubble's personality. Switching then appends a new intro instead of
 * rewriting history. `previousPersonality === null` is hydration (profile,
 * purchases, or a saved transcript), not a user switch.
 */
export function reconcileExperienceThread<T extends ExperienceThreadMessage>(
  messages: T[],
  personality: string,
  previousPersonality: string | null,
  greetings: Record<string, string>
): { messages: T[]; previousPersonality: string } {
  const text = greetingText(personality, greetings);
  const hasUser = messages.some((message) => message.role === "user");
  const switched = previousPersonality !== null && previousPersonality !== personality;

  if (!hasUser) {
    const only = messages.length === 1 ? messages[0] : null;
    if (
      only &&
      only.role === "assistant" &&
      only.personality === personality &&
      only.text === text
    ) {
      return { messages, previousPersonality: personality };
    }
    return {
      messages: [introMessage<T>(personality, text, "sys1")],
      previousPersonality: personality,
    };
  }

  if (!switched) {
    return { messages, previousPersonality: personality };
  }

  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  if (lastAssistant?.personality === personality && lastAssistant.text === text) {
    return { messages, previousPersonality: personality };
  }

  return {
    messages: [
      ...messages,
      introMessage<T>(personality, text, `intro-${personality}-${messages.length}`),
    ],
    previousPersonality: personality,
  };
}
