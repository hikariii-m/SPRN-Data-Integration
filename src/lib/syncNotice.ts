// Messages shown on the dashboard after the Sync button, keyed by the result
// code in the URL (?sync=…). The code comes from the browser, so only our own
// keys are accepted: "constructor" and friends must not reach Object.prototype.

const INFO = "border-[#cde6e3] bg-teal-soft text-teal-dark";
const WARN = "border-flag-yellow/40 bg-flag-yellow-bg text-flag-yellow-fg";

export interface SyncNotice {
  tone: string;
  text: (quarter?: string, at?: string) => string;
}

const NOTICES: Record<string, SyncNotice> = {
  nothing_to_sync: {
    tone: INFO,
    text: (q, at) => (q ? `Nothing new to sync: ${q} was already synced on ${at}.` : "Nothing to sync: no agency data has arrived yet."),
  },
  already_synced: { tone: INFO, text: (q, at) => `Another sync of ${q ?? "this quarter"} finished first (${at ?? "just now"}). Nothing was changed twice.` },
  incomplete: { tone: WARN, text: () => "Sync not run: agency data for the next quarter is missing for some units. Nothing was saved." },
  wrong_role: { tone: WARN, text: () => "Switch to the Officer to run the sync. Nothing was saved." },
  error: { tone: WARN, text: () => "The sync could not be completed and nothing was saved. Please try again; if it keeps failing, tell the system owner." },
};

export function syncNotice(code: string | undefined): SyncNotice | undefined {
  return code && Object.hasOwn(NOTICES, code) ? NOTICES[code] : undefined;
}
