export type NightStudioBillingPeriod = "monthly" | "annual";
export type NightStudioTier = "standard" | "premium" | "pro";

export type NightStudioPlan = {
  id: string;
  tier: NightStudioTier;
  billingPeriod: NightStudioBillingPeriod;
  name: string;
  webPrice: string;
  iapPrice: string;
  webSavingsPercent: number;
  webSavingsLabel: string;
  combinedAnnualSavings?: string;
  preferred?: boolean;
  proBadge?: boolean;
  caps: string;
  perks: string[];
  blurb: string;
};

export const NIGHT_STUDIO_PLAN_GUIDANCE =
  "Annual Premium is the preferred choice for most users, while Pro Annual is built for serious learners and creators honing their craft.";

const STANDARD_CAPS = "10 sessions";
const PREMIUM_CAPS = "20 sessions + 60 voice min";
const PRO_CAPS = "50 sessions + 150 voice min";

export type NightStudioPack = {
  id: string;
  name: string;
  webPrice: string;
  eligibility: string;
};

export const NIGHT_STUDIO_PLANS: NightStudioPlan[] = [
  {
    id: "standard_monthly",
    tier: "standard",
    billingPeriod: "monthly",
    name: "Standard Monthly",
    webPrice: "$18.99/mo",
    iapPrice: "$19.99",
    webSavingsPercent: 5,
    webSavingsLabel: "Save 5% / $1.00/mo vs. in-app",
    caps: STANDARD_CAPS,
    perks: ["10 sessions"],
    blurb: "Core Night Studio practice for one learner.",
  },
  {
    id: "premium_monthly",
    tier: "premium",
    billingPeriod: "monthly",
    name: "Premium Monthly",
    webPrice: "$27.59/mo",
    iapPrice: "$29.99",
    webSavingsPercent: 8,
    webSavingsLabel: "Save 8% / $2.40/mo vs. in-app",
    caps: PREMIUM_CAPS,
    perks: ["20 sessions", "60 voice min"],
    blurb: "More studio time, including voice practice minutes.",
  },
  {
    id: "pro_monthly",
    tier: "pro",
    billingPeriod: "monthly",
    name: "Pro Monthly",
    webPrice: "$44.99/mo",
    iapPrice: "$49.99",
    webSavingsPercent: 10,
    webSavingsLabel: "Save 10% / $5.00/mo vs. in-app",
    caps: PRO_CAPS,
    perks: ["50 sessions", "150 voice min", "Pro Member profile badge", "3 Day-1 Pro perks"],
    blurb: "Full Pro access with the Pro Member profile badge and 3 Day-1 Pro perks.",
  },
  {
    id: "standard_annual",
    tier: "standard",
    billingPeriod: "annual",
    name: "Standard Annual",
    webPrice: "$75.99/yr",
    iapPrice: "$79.99",
    webSavingsPercent: 5,
    webSavingsLabel: "Save 5% / $4.00 vs. in-app annual",
    combinedAnnualSavings: "$163.89/yr total saved vs. monthly in-app",
    caps: STANDARD_CAPS,
    perks: ["10 sessions"],
    blurb: "A full year of Standard, billed once.",
  },
  {
    id: "premium_annual",
    tier: "premium",
    billingPeriod: "annual",
    name: "Premium Annual",
    webPrice: "$220.79/yr",
    iapPrice: "$239.99",
    webSavingsPercent: 8,
    webSavingsLabel: "Save 8% / $19.20 vs. in-app annual",
    combinedAnnualSavings: "$139.09/yr total saved vs. monthly in-app",
    preferred: true,
    caps: PREMIUM_CAPS,
    perks: ["20 sessions", "60 voice min"],
    blurb: "The preferred yearly plan for regular studio practice.",
  },
  {
    id: "pro_annual",
    tier: "pro",
    billingPeriod: "annual",
    name: "Pro Annual",
    webPrice: "$359.99/yr",
    iapPrice: "$399.99",
    webSavingsPercent: 10,
    webSavingsLabel: "Save 10% / $40.00 vs. in-app annual",
    combinedAnnualSavings: "$239.89/yr total saved vs. monthly in-app",
    proBadge: true,
    caps: PRO_CAPS,
    perks: ["50 sessions", "150 voice min", "Pro Member profile badge", "3 Day-1 Pro perks"],
    blurb: "Includes the Pro Member profile badge and 3 Day-1 Pro perks.",
  },
];

export const NIGHT_STUDIO_PACKS: NightStudioPack[] = [
  {
    id: "sessions_5",
    name: "5-session top-up",
    webPrice: "$7.99",
    eligibility: "Standard and above",
  },
  {
    id: "voice_60",
    name: "60 voice minutes",
    webPrice: "$9.99",
    eligibility: "Premium and Pro",
  },
  {
    id: "voice_150",
    name: "150 voice minutes",
    webPrice: "$19.99",
    eligibility: "Premium and Pro",
  },
];

export const NIGHT_STUDIO_INSTITUTIONAL_PATH = "/night-studio/institutional";
