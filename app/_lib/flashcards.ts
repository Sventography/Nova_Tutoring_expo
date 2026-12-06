export type Card = {
  question?: string;
  answer?: string;
  front?: string;
  back?: string;
  explanation?: string;
  type?: string;
  steps?: string[];
};
export type TopicMeta = { id: string; title: string; count: number };

// Expo/Metro supports importing JSON directly.
import data from "./topics-data.json";
import { orderSteps } from "./orderQuestion";

function toQA(card: Card) {
  const q = (card.question ?? card.front)?.toString();
  const a = (card.answer ?? card.back)?.toString();
  const explanation = card.explanation?.toString().trim();
  const order = card.type === "order" ? orderSteps(card.steps) : null;

  return q && a
    ? {
        question: q,
        answer: a,
        explanation: explanation || undefined,
        ...(order ? { type: "order" as const, steps: order } : {}),
      }
    : null;
}

const TOPICS = (data as any)?.topics ?? [];
const MAP: Record<string, { title: string; cards: Card[] }> = {};
for (const t of TOPICS) {
  if (t?.id && t?.title && Array.isArray(t?.cards)) MAP[t.id] = { title: t.title, cards: t.cards };
}

export function getTopics(): TopicMeta[] {
  return Object.entries(MAP).map(([id, v]) => ({ id, title: v.title, count: (v.cards ?? []).length }));
}

export function getCardsById(id: string): Card[] {
  return MAP[id]?.cards ?? [];
}

// Re-export for quiz helper compatibility
export { toQA };
