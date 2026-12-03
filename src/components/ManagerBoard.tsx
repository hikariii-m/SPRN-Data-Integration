"use client";

import Link from "next/link";
import { useState } from "react";
import { FlagBadge } from "@/components/FlagBadge";
import { FLAGS, formatSen } from "@/lib/flags";
import type { FlagStatus, ManagerAlert } from "@/types/sprn";

export interface BoardAlert extends ManagerAlert {
  flag: FlagStatus;
  reasons: string[];
  history: { quarter: string; pchiSen: number; flag: FlagStatus }[];
  quartersOverLimit: number;
  arrears: string;
}

type Decision = { status: "APPROVED" | "REJECTED"; comment: string };

const KIND_LABEL = {
  RED_TRANSITION: "Red transition",
  ARREARS_ESCALATION: "Arrears escalation",
  OVERRIDE_APPROVAL: "Override approval",
} as const;

export function ManagerBoard({ alerts }: { alerts: BoardAlert[] }) {
  const [role, setRole] = useState<"MANAGER" | "OFFICER">("MANAGER");
  const [tab, setTab] = useState<"OPEN" | "DECIDED">("OPEN");
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [selectedId, setSelectedId] = useState<string | null>(alerts[0]?.id ?? null);

  const open = alerts.filter((a) => !decisions[a.id]);
  const decided = alerts.filter((a) => decisions[a.id]);
  const list = tab === "OPEN" ? open : decided;
  const selected = list.find((a) => a.id === selectedId) ?? list[0] ?? null;

  const decide = (id: string, d: Decision) => {
    setDecisions((cur) => ({ ...cur, [id]: d }));
    const next = open.find((a) => a.id !== id);
    setSelectedId(next?.id ?? null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Alert status" className="flex gap-1 rounded-[10px] bg-[#e3e9ee] p-1">
          {(["OPEN", "DECIDED"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`h-9 rounded-[7px] px-3.5 text-sm ${tab === t ? "bg-white font-medium text-ink" : "text-muted"}`}
            >
              {t === "OPEN" ? `Open · ${open.length}` : `Decided · ${decided.length}`}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          Viewing as
          <select value={role} onChange={(e) => setRole(e.target.value as "MANAGER" | "OFFICER")} className="h-9 rounded-md border border-[#c9d3dc] bg-white px-2 text-sm text-ink">
            <option value="MANAGER">Housing Manager</option>
            <option value="OFFICER">Officer (read-only)</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section aria-label={tab === "OPEN" ? "Open alerts" : "Decided alerts"} className="flex min-w-0 flex-[1_1_380px] flex-col gap-2.5">
          {list.length === 0 && (
            <p className="rounded-xl border border-line bg-white px-5 py-8 text-center text-sm text-muted">
              {tab === "OPEN" ? "No open alerts. Everything has been decided." : "Nothing decided yet."}
            </p>
          )}
          {list.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={selected?.id === a.id}
              onClick={() => setSelectedId(a.id)}
              className={`flex flex-col gap-1.5 rounded-xl border bg-white px-4 py-3.5 text-left ${
                selected?.id === a.id ? "border-teal ring-1 ring-teal" : "border-line hover:border-[#c9d3dc]"
              }`}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className={`rounded px-2 py-0.5 text-[11px] font-semibold tracking-wide ${a.priority === "HIGH" ? "bg-flag-red-bg text-flag-red-fg" : "bg-flag-yellow-bg text-flag-yellow-fg"}`}>
                  {a.priority}
                </span>
                <span className="text-[13px] font-medium text-muted">{KIND_LABEL[a.kind]}</span>
                {decisions[a.id] && (
                  <span className="text-[13px] font-medium text-teal-dark">· {decisions[a.id].status === "APPROVED" ? "Approved" : "Rejected"}</span>
                )}
                <span className="ml-auto text-xs text-faint">{a.createdAt}</span>
              </span>
              <span className="text-[15px] font-medium">{a.title}</span>
              <span className="text-[13px] text-muted">{a.summary}</span>
            </button>
          ))}
        </section>

        {selected && (
          <ApprovalDetail
            key={selected.id}
            alert={selected}
            decision={decisions[selected.id]}
            canDecide={role === "MANAGER"}
            onDecide={(d) => decide(selected.id, d)}
          />
        )}
      </div>
    </div>
  );
}

function ApprovalDetail({
  alert, decision, canDecide, onDecide,
}: {
  alert: BoardAlert;
  decision?: Decision;
  canDecide: boolean;
  onDecide: (d: Decision) => void;
}) {
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  const reject = () => {
    if (comment.trim().length < 10) {
      setError("A comment of at least 10 characters is required to reject.");
      return;
    }
    onDecide({ status: "REJECTED", comment });
  };

  return (
    <section aria-labelledby="detail-title" className="flex min-w-0 flex-[999_1_540px] flex-col rounded-xl border border-line bg-white">
      <div className="flex flex-col gap-1.5 border-b border-line-soft px-6 py-4.5">
        <span className="text-xs text-faint">Approval detail · {KIND_LABEL[alert.kind]}</span>
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="detail-title" className="text-xl font-semibold">{alert.title}</h2>
          <FlagBadge flag={alert.flag} withCategory />
          {alert.proposedFlag && (
            <span className="inline-flex items-center gap-2 text-sm text-muted">→ proposed <FlagBadge flag={alert.proposedFlag} /></span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4.5 px-6 py-4.5">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
          {alert.history.map((h) => (
            <Stat key={h.quarter} label={`PCHI ${h.quarter}`} value={formatSen(h.pchiSen)} />
          ))}
          <Stat label="Quarters over limit" value={alert.quartersOverLimit ? `${alert.quartersOverLimit} in a row` : "0"} />
          <Stat label="Arrears" value={alert.arrears} />
        </div>

        {alert.officerReason && (
          <div>
            <h3 className="mb-1.5 text-[15px] font-semibold">Officer&apos;s reason</h3>
            <p className="rounded-lg bg-canvas px-3.5 py-2.5 text-sm">{alert.officerReason}</p>
          </div>
        )}

        <div>
          <h3 className="mb-1.5 text-[15px] font-semibold">Why the system flagged this</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-[#33424f]">
            {alert.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>

        <div className="rounded-[10px] border border-[#cde6e3] bg-teal-soft px-4 py-3.5">
          <h3 className="mb-1.5 text-[15px] font-semibold text-teal-dark">If you approve</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
            {alert.ifApproved.map((s) => <li key={s}>{s}</li>)}
          </ol>
        </div>

        {decision ? (
          <p role="status" className="rounded-lg bg-canvas px-3.5 py-3 text-sm">
            <strong className="font-semibold">{decision.status === "APPROVED" ? "Approved" : "Rejected"}</strong>
            {decision.comment ? ` · “${decision.comment}”` : ""} · recorded in the audit log{" "}
            <span className="text-muted">(prototype: not saved)</span>
          </p>
        ) : canDecide ? (
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Comment (required to reject)
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => { setComment(e.target.value); setError(null); }}
              placeholder="Add context for the officer and the audit log"
              className="resize-y rounded-lg border border-[#c9d3dc] px-3 py-2.5 text-sm font-normal"
            />
            {error && <span role="alert" className="text-[13px] font-normal text-flag-red-fg">{error}</span>}
          </label>
        ) : (
          <p className="text-sm text-muted">Only the Housing Manager can decide. Switch “Viewing as” to act.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-6 py-4">
        <Link href={`/tenants/${alert.tenantId}`} className="inline-flex min-h-11 items-center text-sm font-medium text-teal no-underline">
          Open full dossier
        </Link>
        {!decision && canDecide && (
          <div className="flex gap-2.5">
            <button type="button" onClick={reject} className="h-11 rounded-lg border border-[#e3b4b4] bg-white px-4 text-sm font-medium text-flag-red-fg">
              Reject
            </button>
            <button
              type="button"
              onClick={() => onDecide({ status: "APPROVED", comment: comment.trim() })}
              className="h-11 rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark"
            >
              {alert.kind === "RED_TRANSITION" ? "Approve & start notice" : alert.kind === "OVERRIDE_APPROVAL" ? `Approve ${FLAGS[alert.proposedFlag ?? alert.flag].label}` : "Approve recovery"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-canvas px-3.5 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-mono text-[17px]">{value}</div>
    </div>
  );
}
