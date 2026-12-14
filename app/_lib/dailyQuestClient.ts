export type QuestId = 'complete_quiz' | 'quiz_correct_10' | 'quiz_score_80';
export type ServerQuest = { id: QuestId; target: number; rewardCoins: number; progress: number; claimed: boolean };
export type QuestReply = { status: 'status' | 'applied' | 'duplicate' | 'incomplete'; dateKey: string; coins_awarded: number; debt_paid?: number; balance: number; quests: ServerQuest[]; bonusClaimed: boolean; bonusRewardCoins: number };
const ids: QuestId[] = ['complete_quiz', 'quiz_correct_10', 'quiz_score_80'];
function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
export function parseDailyQuestReply(value: unknown): QuestReply {
  if (!value || typeof value !== 'object') throw new Error('Invalid Daily Quest receipt.');
  const data = value as Record<string, unknown>;
  if (!['status', 'applied', 'duplicate', 'incomplete'].includes(String(data.status)) ||
      typeof data.dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.dateKey) ||
      new Date(data.dateKey + 'T00:00:00Z').toISOString().slice(0, 10) !== data.dateKey ||
      !integer(data.balance, 0) || !integer(data.coins_awarded, 0, 100) ||
      (data.status !== 'applied' && data.coins_awarded !== 0) ||
      !integer(data.bonusRewardCoins, 1, 100) || typeof data.bonusClaimed !== 'boolean' ||
      !Array.isArray(data.quests) || data.quests.length !== 3) throw new Error('Invalid Daily Quest receipt.');
  const seen = new Set<string>();
  const quests: ServerQuest[] = data.quests.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid Daily Quest.');
    const quest = entry as Record<string, unknown>;
    if (!ids.includes(quest.id as QuestId) || seen.has(String(quest.id)) ||
        !integer(quest.target, 1, 20) || !integer(quest.rewardCoins, 1, 100) ||
        !integer(quest.progress, 0, quest.target) || typeof quest.claimed !== 'boolean') throw new Error('Invalid Daily Quest.');
    seen.add(String(quest.id));
    return { id: quest.id as QuestId, target: quest.target, rewardCoins: quest.rewardCoins, progress: quest.progress, claimed: quest.claimed };
  });
  if (data.debt_paid !== undefined && !integer(data.debt_paid, 0, 9007199254740991)) {
    throw new Error('Invalid Daily Quest.');
  }
  return { status: data.status as QuestReply['status'], dateKey: data.dateKey, coins_awarded: data.coins_awarded,
    ...(typeof data.debt_paid === 'number' ? { debt_paid: data.debt_paid } : {}),
    balance: data.balance, quests, bonusClaimed: data.bonusClaimed, bonusRewardCoins: data.bonusRewardCoins };
}
export async function fetchDailyQuests(token: string, claim?: QuestId | 'bonus'): Promise<QuestReply> {
  const base = (process.env.EXPO_PUBLIC_BACKEND_URL || 'https://nove-tutoring-backend.onrender.com').replace(/\/+$/, '');
  const url = new URL(base);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) ||
      url.username || url.password || url.search || url.hash) throw new Error('Invalid Daily Quest backend.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(base + '/api/wallet/daily-quests', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(claim ? { claim } : {}), signal: controller.signal,
      redirect: 'error', credentials: 'omit', cache: 'no-store',
    });
    if (!response.ok) throw new Error('Daily Quest server could not confirm this reward.');
    return parseDailyQuestReply(await response.json());
  } finally { clearTimeout(timeout); }
}
