/**
 * A blocked or unchecked Ask reply is still a normal assistant message.
 * It is not an error banner, a toast, or a retry.
 */
export function assistantMessageFromAsk(result: {
  ok: boolean;
  data?: { answer?: unknown } | null;
}): { role: "assistant"; text: string } | null {
  if (!result.ok || !result.data || typeof result.data.answer !== "string") return null;
  const text = result.data.answer.trim();
  if (!text) return null;
  return { role: "assistant", text };
}
