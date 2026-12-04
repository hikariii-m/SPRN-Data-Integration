import { en, type Dict } from "@/i18n/en";
import type { Agency, FlagStatus } from "@/types/sprn";

// Colours for each flag. Every flag always shows its name (from the language
// dictionary, `t.flags`) next to its colour, so meaning never relies on colour alone.
export const FLAGS: Record<FlagStatus, { badge: string; dot: string; text: string; panel: string }> = {
  GREEN: {
    badge: "bg-flag-green-bg text-flag-green-fg",
    dot: "bg-flag-green",
    text: "text-flag-green-fg",
    panel: "bg-flag-green-bg/50 border-flag-green/30",
  },
  YELLOW: {
    badge: "bg-flag-yellow-bg text-flag-yellow-fg",
    dot: "bg-flag-yellow",
    text: "text-flag-yellow-fg",
    panel: "bg-flag-yellow-bg/50 border-flag-yellow/30",
  },
  AMBER: {
    badge: "bg-flag-amber-bg text-flag-amber-fg",
    dot: "bg-flag-amber",
    text: "text-flag-amber-fg",
    panel: "bg-flag-amber-bg/50 border-flag-amber/30",
  },
  PURPLE: {
    badge: "bg-flag-purple-bg text-flag-purple-fg",
    dot: "bg-flag-purple",
    text: "text-flag-purple-fg",
    panel: "bg-flag-purple-bg/50 border-flag-purple/30",
  },
  RED: {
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

// The request codes each agency accepts (the database checks the same list).
// Names, descriptions and request labels are in the language dictionary (`t.agencies`).
export const AGENCIES: Record<Agency, { requests: { code: string }[] }> = {
  EKASIH_JKM: { requests: [{ code: "WELFARE_AID" }, { code: "OKU_MEDICAL" }, { code: "RENT_RESTRUCTURING" }] },
  LHDN_PADU: { requests: [{ code: "INCOME_VERIFICATION" }, { code: "HOUSEHOLD_CHECK" }] },
  JPN_FINANCE_LEGAL: { requests: [{ code: "DEBT_RECOVERY_NOTICE" }, { code: "ARREARS_RECOVERY" }] },
  PR1MA_KPKT_RTO: { requests: [{ code: "TRANSITION_PLACEMENT" }, { code: "RTO_ELIGIBILITY" }] },
};

/** "WELFARE_AID" → "Welfare aid assessment" (or its BM text). An unknown code is shown as it is. */
export function requestLabel(agency: Agency, code: string, t: Dict = en): string {
  return Object.hasOwn(t.agencies[agency].requests, code) ? t.agencies[agency].requests[code] : code;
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
