"use client";

import { useState } from "react";
import { Modal } from "@/components/Modal";
import { AGENCIES, DEFAULT_AGENCY, FLAGS, FLAG_ORDER } from "@/lib/flags";
import type { Agency, FlagStatus } from "@/types/sprn";

interface Props {
  tenantName: string;
  unit: string;
  flag: FlagStatus;
}

const btnSecondary =
  "inline-flex h-11 items-center rounded-lg border border-[#c9d3dc] bg-white px-4 text-sm text-ink hover:border-muted";
const btnPrimary =
  "inline-flex h-11 items-center rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark";

export function DossierActions({ tenantName, unit, flag }: Props) {
  const [open, setOpen] = useState<"referral" | "override" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const defaultAgency = DEFAULT_AGENCY[flag];

  const finish = (message: string) => {
    setOpen(null);
    setDone(message);
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className={btnSecondary} onClick={() => setOpen("override")}>
          Request override
        </button>
        {defaultAgency ? (
          <button type="button" className={btnPrimary} onClick={() => setOpen("referral")}>
            Refer to {AGENCIES[defaultAgency].name.split(" (")[0]}
          </button>
        ) : (
          <button type="button" className={btnSecondary} onClick={() => setOpen("referral")}>
            Refer to an agency
          </button>
        )}
      </div>
      {done && (
        <p role="status" className="text-sm text-teal-dark">
          {done} <span className="text-muted">(prototype: not saved)</span>
        </p>
      )}

      <Modal open={open === "referral"} onClose={() => setOpen(null)} labelledBy="ref-title">
        <ReferralForm
          tenantName={tenantName}
          unit={unit}
          flag={flag}
          onCancel={() => setOpen(null)}
          onSubmit={(agency) => finish(`Referral to ${AGENCIES[agency].name} submitted and logged.`)}
        />
      </Modal>
      <Modal open={open === "override"} onClose={() => setOpen(null)} labelledBy="ovr-title">
        <OverrideForm
          tenantName={tenantName}
          unit={unit}
          flag={flag}
          onCancel={() => setOpen(null)}
          onSubmit={(to) => finish(`Override to ${FLAGS[to].label} sent to the Housing Manager for approval.`)}
        />
      </Modal>
    </div>
  );
}

function DialogHeader({ id, title, subtitle, onClose }: { id: string; title: string; subtitle: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-5">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-xl font-semibold">{title}</h2>
        <span className="text-sm text-muted">{subtitle}</span>
      </div>
      <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-canvas">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  );
}

function ReferralForm({
  tenantName, unit, flag, onCancel, onSubmit,
}: Props & { onCancel: () => void; onSubmit: (agency: Agency) => void }) {
  const suggested = DEFAULT_AGENCY[flag];
  const [agency, setAgency] = useState<Agency>(suggested ?? "LHDN_PADU");
  const [requests, setRequests] = useState<string[]>(suggested ? AGENCIES[suggested].requests.slice(0, 2) : []);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const pickAgency = (a: Agency) => {
    setAgency(a);
    setRequests([]);
    setError(null);
  };
  const toggle = (r: string) => {
    setRequests((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
    setError(null);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (requests.length === 0) return setError("Choose at least one request.");
    if (notes.trim().length < 10) return setError("Add a short note for the agency (at least 10 characters).");
    onSubmit(agency);
  };

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader
        id="ref-title"
        title="Refer to agency"
        subtitle={<>{tenantName} · <span className="font-mono">{unit}</span> · <span className={`font-medium ${FLAGS[flag].text}`}>{FLAGS[flag].label}</span></>}
        onClose={onCancel}
      />
      <div className="flex max-h-[65vh] flex-col gap-5 overflow-y-auto px-6 py-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Agency</legend>
          {(Object.keys(AGENCIES) as Agency[]).map((a) => (
            <label
              key={a}
              className={`flex cursor-pointer items-center gap-3 rounded-[10px] border px-3.5 py-3 text-sm ${
                agency === a ? "border-teal bg-teal-soft" : "border-line"
              }`}
            >
              <input type="radio" name="agency" checked={agency === a} onChange={() => pickAgency(a)} className="size-[18px] accent-teal" />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="font-medium">{AGENCIES[a].name}</span>
                <span className="text-xs text-muted">{AGENCIES[a].description}</span>
              </span>
              {a === suggested && (
                <span className="rounded bg-[#ddf0ee] px-2 py-0.5 text-xs text-teal-dark">Suggested for {FLAGS[flag].label}</span>
              )}
            </label>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-2 text-sm font-medium">What are you requesting?</legend>
          {AGENCIES[agency].requests.map((r) => (
            <label key={r} className="flex min-h-8 items-center gap-2.5 text-sm">
              <input type="checkbox" checked={requests.includes(r)} onChange={() => toggle(r)} className="size-[18px] accent-teal" />
              {r}
            </label>
          ))}
        </fieldset>

        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Notes for the agency
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => { setNotes(e.target.value); setError(null); }}
            placeholder="What has changed for this household, and what you are asking the agency to do"
            className="resize-y rounded-lg border border-[#c9d3dc] px-3 py-2.5 text-sm font-normal"
          />
        </label>

        <div className="rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-muted">
          <span className="block font-medium text-ink">Attached automatically</span>
          Household summary, PCHI breakdown and arrears history from this dossier. No full IC number is shared.
        </div>
        {error && <p role="alert" className="text-[13px] text-flag-red-fg">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-6 py-4">
        <span className="text-xs text-muted">Submitting records an entry in the audit log.</span>
        <div className="flex gap-2.5">
          <button type="button" className={btnSecondary} onClick={onCancel}>Cancel</button>
          <button type="submit" className={btnPrimary}>Submit referral</button>
        </div>
      </div>
    </form>
  );
}

function OverrideForm({
  tenantName, unit, flag, onCancel, onSubmit,
}: Props & { onCancel: () => void; onSubmit: (to: FlagStatus) => void }) {
  const options = FLAG_ORDER.filter((f) => f !== flag);
  const [to, setTo] = useState<FlagStatus>(options[0]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 20) return setError("Explain the reason in at least 20 characters. The Manager and the audit log rely on it.");
    onSubmit(to);
  };

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader
        id="ovr-title"
        title="Request override"
        subtitle={<>{tenantName} · <span className="font-mono">{unit}</span> · engine result <span className={`font-medium ${FLAGS[flag].text}`}>{FLAGS[flag].label}</span></>}
        onClose={onCancel}
      />
      <div className="flex flex-col gap-5 px-6 py-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Proposed flag
          <select value={to} onChange={(e) => setTo(e.target.value as FlagStatus)} className="h-11 rounded-lg border border-[#c9d3dc] bg-white px-3 text-sm font-normal">
            {options.map((f) => (
              <option key={f} value={f}>{FLAGS[f].label} · {FLAGS[f].category}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Reason
          <textarea
            rows={4}
            value={reason}
            onChange={(e) => { setReason(e.target.value); setError(null); }}
            placeholder="Evidence the engine did not see, e.g. documents the tenant provided"
            className="resize-y rounded-lg border border-[#c9d3dc] px-3 py-2.5 text-sm font-normal"
          />
        </label>
        <div className="rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-muted">
          The Housing Manager must approve this. Until then the engine result stays in force, and both are kept on record.
        </div>
        {error && <p role="alert" className="text-[13px] text-flag-red-fg">{error}</p>}
      </div>
      <div className="flex justify-end gap-2.5 border-t border-line-soft px-6 py-4">
        <button type="button" className={btnSecondary} onClick={onCancel}>Cancel</button>
        <button type="submit" className={btnPrimary}>Send for approval</button>
      </div>
    </form>
  );
}
