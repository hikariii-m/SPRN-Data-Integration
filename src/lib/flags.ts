import type { Agency, FlagStatus } from "@/types/sprn";

// Display metadata for each flag. Every flag always shows its name next to
// its colour, so meaning never relies on colour alone.
export const FLAGS: Record<
  FlagStatus,
  { label: string; category: string; action: string; badge: string; dot: string; text: string; panel: string }
> = {
  GREEN: {
    label: "Green",
    category: "Compliant & eligible",
    action: "Automated lease renewal, no manual step needed.",
    badge: "bg-flag-green-bg text-flag-green-fg",
    dot: "bg-flag-green",
    text: "text-flag-green-fg",
    panel: "bg-flag-green-bg/50 border-flag-green/30",
  },
  YELLOW: {
    label: "Yellow",
    category: "Boundary · monitor",
    action: "Schedule a pre-audit check of volatile or gig income.",
    badge: "bg-flag-yellow-bg text-flag-yellow-fg",
    dot: "bg-flag-yellow",
    text: "text-flag-yellow-fg",
    panel: "bg-flag-yellow-bg/50 border-flag-yellow/30",
  },
  AMBER: {
    label: "Amber",
    category: "Vulnerable hardship",
    action: "Inability to pay: start rent restructuring and a welfare referral.",
    badge: "bg-flag-amber-bg text-flag-amber-fg",
    dot: "bg-flag-amber",
    text: "text-flag-amber-fg",
    panel: "bg-flag-amber-bg/50 border-flag-amber/30",
  },
  PURPLE: {
    label: "Purple",
    category: "Wilful default",
    action: "Refusal to pay: issue a formal debt recovery notice.",
    badge: "bg-flag-purple-bg text-flag-purple-fg",
    dot: "bg-flag-purple",
    text: "text-flag-purple-fg",
    panel: "bg-flag-purple-bg/50 border-flag-purple/30",
  },
  RED: {
    label: "Red",
    category: "Over-qualified",
    action: "Start the 60-day reassessment notice and 6-month transition plan (Manager sign-off).",
    badge: "bg-flag-red-bg text-flag-red-fg",
    dot: "bg-flag-red",
    text: "text-flag-red-fg",
    panel: "bg-flag-red-bg/50 border-flag-red/30",
  },
};

export const FLAG_ORDER: FlagStatus[] = ["GREEN", "YELLOW", "AMBER", "PURPLE", "RED"];

export function parseFlag(value: string | undefined): FlagStatus | undefined {
  if (!value) return undefined;
  const upper = value.toUpperCase();
  return (FLAG_ORDER as string[]).includes(upper) ? (upper as FlagStatus) : undefined;
}

// The referral agency for each flag (BRIEF: Flag → agency). Green has none, and a
// referral must go to the agency that matches the flag (ticket 5, decision A).
export const DEFAULT_AGENCY: Record<FlagStatus, Agency | null> = {
  GREEN: null,
  YELLOW: "LHDN_PADU",
  AMBER: "EKASIH_JKM",
  PURPLE: "JPN_FINANCE_LEGAL",
  RED: "PR1MA_KPKT_RTO",
};

export const AGENCIES: Record<Agency, { name: string; description: string; requests: { code: string; label: string }[] }> = {
  EKASIH_JKM: {
    name: "eKasih (ICU JPM) / JKM",
    description: "Welfare aid, medical and OKU assistance",
    requests: [
      { code: "WELFARE_AID", label: "Welfare aid assessment" },
      { code: "OKU_MEDICAL", label: "OKU / medical assistance" },
      { code: "RENT_RESTRUCTURING", label: "Rent restructuring plan (JPN internal)" },
    ],
  },
  LHDN_PADU: {
    name: "LHDN / PADU verification",
    description: "Request an updated income check",
    requests: [
      { code: "INCOME_VERIFICATION", label: "Updated income verification" },
      { code: "HOUSEHOLD_CHECK", label: "Household composition check" },
    ],
  },
  JPN_FINANCE_LEGAL: {
    name: "JPN Finance / Legal",
    description: "Ability-to-pay dossier for arrears recovery",
    requests: [
      { code: "DEBT_RECOVERY_NOTICE", label: "Formal debt recovery notice" },
      { code: "ARREARS_RECOVERY", label: "Administrative arrears recovery" },
    ],
  },
  PR1MA_KPKT_RTO: {
    name: "PR1MA / KPKT Rent-to-Own",
    description: "Housing transition placement",
    requests: [
      { code: "TRANSITION_PLACEMENT", label: "Housing transition placement" },
      { code: "RTO_ELIGIBILITY", label: "Rent-to-Own eligibility check" },
    ],
  },
};

/** "WELFARE_AID" → "Welfare aid assessment" (English; BM in ticket 9). */
export function requestLabel(agency: Agency, code: string): string {
  return AGENCIES[agency].requests.find((r) => r.code === code)?.label ?? code;
}

/**
 * Integer sen → "RM 1,234" (whole ringgit) or "RM 1,234.56". Formatting only:
 * the number itself never becomes a float ringgit amount anywhere else.
 */
export function formatSen(sen: number): string {
  const sign = sen < 0 ? "−" : "";
  const abs = Math.abs(sen);
  const whole = Math.trunc(abs / 100).toLocaleString("en-MY");
  const rest = abs % 100;
  return rest === 0 ? `${sign}RM ${whole}` : `${sign}RM ${whole}.${String(rest).padStart(2, "0")}`;
}

/** Integer tenths → "3.2". */
export function formatTenths(tenths: number): string {
  return `${Math.trunc(tenths / 10)}.${Math.abs(tenths % 10)}`;
}
