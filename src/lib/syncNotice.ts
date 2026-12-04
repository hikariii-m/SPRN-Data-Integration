// Messages shown on the dashboard after the Sync button, keyed by the result
// code in the URL (?sync=…). The code comes from the browser, so only our own
// keys are accepted: "constructor" and friends must not reach Object.prototype.

import { en, type Dict } from "@/i18n/en";

const INFO = "border-[#cde6e3] bg-teal-soft text-teal-dark";
const WARN = "border-flag-yellow/40 bg-flag-yellow-bg text-flag-yellow-fg";

export interface SyncNotice {
  tone: string;
  text: (quarter?: string, at?: string) => string;
}

type NoticeCode = keyof Dict["syncNotice"];

const TONES: Record<NoticeCode, string> = {
  nothing_to_sync: INFO,
  already_synced: INFO,
  incomplete: WARN,
  wrong_role: WARN,
  error: WARN,
};

export function syncNotice(code: string | undefined, t: Dict = en): SyncNotice | undefined {
  if (!code || !Object.hasOwn(TONES, code)) return undefined;
  const key = code as NoticeCode;
  return { tone: TONES[key], text: t.syncNotice[key] };
}
