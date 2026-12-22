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

export const NIGHT_STUDIO_INCLUDED_FOOTNOTE =
  "Sessions are guided practice sessions in any of the 9 Night Studio studios. Voice minutes are minutes of spoken AI coaching on Premium and Pro. Both refresh monthly.";

const STANDARD_CAPS = "10 guided sessions / month";
const PREMIUM_CAPS = "20 guided sessions + 60 min spoken coaching / month";
const PRO_CAPS = "50 guided sessions + 150 min spoken coaching / month";

const STANDARD_PERKS = [
  "Full lessons in all 9 Night Studio studios",
  "Written AI coaching",
];
const PREMIUM_PERKS = [
  "20 guided sessions / month",
  "60 min of spoken AI coaching / month",
  "Everything in Standard",
  "All 9 interactive studios + spoken AI coaching",
];
const PRO_PERKS = [
  "50 guided sessions / month",
  "150 min of spoken AI coaching / month",
  "Everything in Premium",
  "Pro Member profile badge",
  "Quarterly review from a real instructor",
  "Priority AI coaching + your personal practice roadmap",
  "Offline downloads + early access to new studios",
];

const STANDARD_BLURB = "Core Night Studio practice with written AI coaching, for one learner.";
const PREMIUM_BLURB = "More studio time, plus spoken AI coaching that talks you through practice.";
const PRO_MONTHLY_BLURB = "The most studio time and spoken coaching, plus the Pro Member badge, instructor review, and offline downloads.";
const PRO_ANNUAL_BLURB = "Includes the Pro Member profile badge, a quarterly instructor review, and early access to new studios.";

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
    perks: STANDARD_PERKS,
    blurb: STANDARD_BLURB,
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
    perks: PREMIUM_PERKS,
    blurb: PREMIUM_BLURB,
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
    perks: PRO_PERKS,
    blurb: PRO_MONTHLY_BLURB,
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
    perks: STANDARD_PERKS,
    blurb: STANDARD_BLURB,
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
    perks: PREMIUM_PERKS,
    blurb: PREMIUM_BLURB,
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
    perks: PRO_PERKS,
    blurb: PRO_ANNUAL_BLURB,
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
