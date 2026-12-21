/** Canonical Night Studio subscription catalog. Display prices are USD fallbacks. */

export type NightStudioPeriod = "monthly" | "annual";
export type NightStudioTierId = "standard" | "premium" | "pro";

export type NightStudioPlan = {
  id: string;
  tier: NightStudioTierId;
  period: NightStudioPeriod;
  name: string;
  priceUsd: number;
  priceLabel: string;
  appleProductId: string;
  preferred: boolean;
  perks: readonly string[];
};

export const NIGHT_STUDIO_PLANS: readonly NightStudioPlan[] = [
  {
    id: "standard-monthly",
    tier: "standard",
    period: "monthly",
    name: "Standard",
    priceUsd: 19.99,
    priceLabel: "$19.99/mo",
    appleProductId: "night_studio_standard_monthly",
    preferred: false,
    perks: ["10 sessions", "Full Night Studio lessons", "Coin rewards for finished work"],
  },
  {
    id: "premium-monthly",
    tier: "premium",
    period: "monthly",
    name: "Premium",
    priceUsd: 29.99,
    priceLabel: "$29.99/mo",
    appleProductId: "night_studio_premium_monthly",
    preferred: false,
    perks: ["20 sessions + 60 voice min", "Everything in Standard", "Guitar neck and Learn to Sing sessions"],
  },
  {
    id: "pro-monthly",
    tier: "pro",
    period: "monthly",
    name: "Pro",
    priceUsd: 49.99,
    priceLabel: "$49.99/mo",
    appleProductId: "night_studio_pro_monthly",
    preferred: false,
    perks: ["50 sessions + 150 voice min", "Pro Member profile badge", "Three Day-1 Pro perks"],
  },
  {
    id: "standard-annual",
    tier: "standard",
    period: "annual",
    name: "Standard",
    priceUsd: 79.99,
    priceLabel: "$79.99/yr",
    appleProductId: "night_studio_standard_annual",
    preferred: false,
    perks: ["10 sessions", "Full Night Studio lessons", "Coin rewards for finished work"],
  },
  {
    id: "premium-annual",
    tier: "premium",
    period: "annual",
    name: "Premium",
    priceUsd: 239.99,
    priceLabel: "$239.99/yr",
    appleProductId: "night_studio_premium_annual",
    preferred: true,
    perks: ["20 sessions + 60 voice min", "Everything in Standard", "Guitar neck and Learn to Sing sessions"],
  },
  {
    id: "pro-annual",
    tier: "pro",
    period: "annual",
    name: "Pro",
    priceUsd: 399.99,
    priceLabel: "$399.99/yr",
    appleProductId: "night_studio_pro_annual",
    preferred: false,
    perks: ["50 sessions + 150 voice min", "Pro Member profile badge", "Three Day-1 Pro perks"],
  },
] as const;

export const NIGHT_STUDIO_PLAN_GUIDANCE =
  "Annual Premium is the preferred choice for most users, while Pro Annual is built for serious learners and creators honing their craft";

export const NIGHT_STUDIO_PRODUCT_IDS = NIGHT_STUDIO_PLANS.map((plan) => plan.appleProductId);

export function plansForPeriod(period: NightStudioPeriod): NightStudioPlan[] {
  return NIGHT_STUDIO_PLANS.filter((plan) => plan.period === period);
}

export function planById(id: string): NightStudioPlan | undefined {
  return NIGHT_STUDIO_PLANS.find((plan) => plan.id === id);
}

export function planByProductId(productId: string): NightStudioPlan | undefined {
  return NIGHT_STUDIO_PLANS.find((plan) => plan.appleProductId === productId);
}

export function preferredPlans(): NightStudioPlan[] {
  return NIGHT_STUDIO_PLANS.filter((plan) => plan.preferred);
}

export function formatUsd(amount: number): string {
  return "$" + amount.toFixed(2);
}
