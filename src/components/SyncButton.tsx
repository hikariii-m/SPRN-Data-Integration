"use client";

import { useFormStatus } from "react-dom";
import { runSyncAction } from "@/app/sync/actions";
import { dict, type Lang } from "@/i18n";

function Submit({ lang }: { lang: Lang }) {
  const t = dict(lang);
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-[18px] text-sm font-semibold text-white shadow-[0_6px_16px_var(--accent-glow)] hover:bg-accent-strong disabled:cursor-wait disabled:opacity-70"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={pending ? "animate-spin" : undefined}>
        <path d="M20 11a8 8 0 0 0-14.9-4M4 13a8 8 0 0 0 14.9 4" />
        <path d="M4 4v4h4M20 20v-4h-4" />
      </svg>
      {pending ? t.syncButton.pending : t.syncButton.idle}
    </button>
  );
}

/** Posts to the server; a second click while it runs is disabled here and refused by the database anyway. */
export function SyncButton({ lang }: { lang: Lang }) {
  return (
    <form action={runSyncAction}>
      <Submit lang={lang} />
    </form>
  );
}
