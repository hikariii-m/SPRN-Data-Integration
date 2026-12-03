"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { submitOverrideAction } from "@/app/overrides/actions";
import { submitReferralAction } from "@/app/referrals/actions";
import { Modal } from "@/components/Modal";
import { AGENCIES, DEFAULT_AGENCY, FLAGS, FLAG_ORDER } from "@/lib/flags";
import type { OverrideFormState } from "@/lib/overrides";
import type { ReferralFormState } from "@/lib/referrals";
import type { FlagStatus } from "@/types/sprn";

interface Props {
  unitId: string; // lower-cased unit code, the route id
  tenantName: string;
  unit: string;
  flag: FlagStatus; // the engine's result (what an override disagrees with)
  /** The flag shown, which referrals follow (an approved override counts). Defaults to the engine's. */
  displayFlag?: FlagStatus;
  /** Set when this flag result was already referred (one per agency per result). */
  referredOn?: string;
  /** Set while an override request waits for the Housing Manager (one at a time). */
  pendingOverride?: { proposedFlag: FlagStatus; since: string };
}

type FormProps = Pick<Props, "unitId" | "tenantName" | "unit" | "flag">;

const btnSecondary =
  "inline-flex h-11 items-center rounded-lg border border-[#c9d3dc] bg-white px-4 text-sm text-ink hover:border-muted";
const btnPrimary =
  "inline-flex h-11 items-center rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark";

export function DossierActions({ unitId, tenantName, unit, flag, displayFlag = flag, referredOn, pendingOverride }: Props) {
  const [open, setOpen] = useState<"referral" | "override" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const defaultAgency = DEFAULT_AGENCY[displayFlag];

  const finish = (message: string) => {
    setOpen(null);
    setDone(message);
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2.5">
        {!pendingOverride && (
          <button type="button" className={btnSecondary} onClick={() => setOpen("override")}>
            Request override
          </button>
        )}
        {defaultAgency && !referredOn && (
          <button type="button" className={btnPrimary} onClick={() => setOpen("referral")}>
            Refer to {AGENCIES[defaultAgency].name.split(" (")[0]}
          </button>
        )}
      </div>
      {defaultAgency && referredOn && (
        <p className="text-sm text-muted">Referred to {AGENCIES[defaultAgency].name} on {referredOn}.</p>
      )}
      {!defaultAgency && <p className="text-sm text-muted">No referral route for {FLAGS[displayFlag].label}.</p>}
      {pendingOverride && (
        <p className="text-sm text-muted">
          Override to {FLAGS[pendingOverride.proposedFlag].label} pending with the Housing Manager since {pendingOverride.since}.
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-teal-dark">
          {done}
        </p>
      )}

      <Modal open={open === "referral"} onClose={() => setOpen(null)} labelledBy="ref-title">
        {defaultAgency && (
          <ReferralForm unitId={unitId} tenantName={tenantName} unit={unit} flag={displayFlag} onCancel={() => setOpen(null)} onDone={finish} />
        )}
      </Modal>
      <Modal open={open === "override"} onClose={() => setOpen(null)} labelledBy="ovr-title">
        <OverrideForm unitId={unitId} tenantName={tenantName} unit={unit} flag={flag} onCancel={() => setOpen(null)} onDone={finish} />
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

function SubmitReferral() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={`${btnPrimary} disabled:cursor-wait disabled:opacity-70`}>
      {pending ? "Submitting…" : "Submit referral"}
    </button>
  );
}

function ReferralForm({
  unitId, tenantName, unit, flag, onCancel, onDone,
}: FormProps & { onCancel: () => void; onDone: (message: string) => void }) {
  const agency = DEFAULT_AGENCY[flag]!; // the agency that matches the flag; the server derives it again
  // One key per opened form: a double click or retry sends the same key and is saved once.
  const [submitKey] = useState(() => crypto.randomUUID());
  const [state, formAction] = useActionState<ReferralFormState, FormData>(submitReferralAction, { ok: false });

  useEffect(() => {
    if (state.ok && state.message) onDone(state.message);
  }, [state, onDone]);

  const err = state.fieldErrors ?? {};

  return (
    // React resets a form after its action; the key remounts it with what was submitted as the defaults.
    <form key={state.attempt ?? 0} action={formAction} noValidate>
      <input type="hidden" name="unitId" value={unitId} />
      <input type="hidden" name="submitKey" value={submitKey} />
      <input type="hidden" name="flagShown" value={flag} />
      <DialogHeader
        id="ref-title"
        title="Refer to agency"
        subtitle={<>{tenantName} · <span className="font-mono">{unit}</span> · <span className={`font-medium ${FLAGS[flag].text}`}>{FLAGS[flag].label}</span></>}
        onClose={onCancel}
      />
      <div className="flex max-h-[65vh] flex-col gap-5 overflow-y-auto px-6 py-5">
        <div className="flex flex-col gap-1 rounded-[10px] border border-teal bg-teal-soft px-3.5 py-3 text-sm">
          <span className="text-xs text-muted">Agency for {FLAGS[flag].label}</span>
          <span className="font-medium">{AGENCIES[agency].name}</span>
          <span className="text-xs text-muted">{AGENCIES[agency].description}</span>
        </div>

        <fieldset className="flex flex-col gap-1" aria-describedby={err.requests ? "ref-requests-error" : undefined}>
          <legend className="mb-2 text-sm font-medium">What are you requesting?</legend>
          {AGENCIES[agency].requests.map((r, i) => (
            <label key={r.code} className="flex min-h-8 items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                name="requests"
                value={r.code}
                defaultChecked={state.values ? state.values.requests.includes(r.code) : i < 2}
                className="size-[18px] accent-teal"
              />
              {r.label}
            </label>
          ))}
          {err.requests && <p id="ref-requests-error" role="alert" className="text-[13px] text-flag-red-fg">{err.requests}</p>}
        </fieldset>

        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Notes for the agency
          <textarea
            name="notes"
            rows={4}
            defaultValue={state.values?.notes}
            aria-invalid={Boolean(err.notes)}
            aria-describedby={err.notes ? "ref-notes-error" : undefined}
            placeholder="What has changed for this household, and what you are asking the agency to do"
            className="resize-y rounded-lg border border-[#c9d3dc] px-3 py-2.5 text-sm font-normal"
          />
          {err.notes && <span id="ref-notes-error" role="alert" className="text-[13px] font-normal text-flag-red-fg">{err.notes}</span>}
        </label>

        <div className="rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-muted">
          <span className="block font-medium text-ink">Attached automatically</span>
          Household summary, PCHI breakdown and arrears history from this dossier. No full IC number is shared.
        </div>
        {err.form && <p role="alert" className="text-[13px] text-flag-red-fg">{err.form}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-6 py-4">
        <span className="text-xs text-muted">Submitting records an entry in the audit log.</span>
        <div className="flex gap-2.5">
          <button type="button" className={btnSecondary} onClick={onCancel}>Cancel</button>
          <SubmitReferral />
        </div>
      </div>
    </form>
  );
}

function SubmitOverride() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={`${btnPrimary} disabled:cursor-wait disabled:opacity-70`}>
      {pending ? "Sending…" : "Send for approval"}
    </button>
  );
}

function OverrideForm({
  unitId, tenantName, unit, flag, onCancel, onDone,
}: FormProps & { onCancel: () => void; onDone: (message: string) => void }) {
  const options = FLAG_ORDER.filter((f) => f !== flag);
  // One key per opened form: a double click or retry is saved once.
  const [submitKey] = useState(() => crypto.randomUUID());
  const [state, formAction] = useActionState<OverrideFormState, FormData>(submitOverrideAction, { ok: false });

  useEffect(() => {
    if (state.ok && state.message) onDone(state.message);
  }, [state, onDone]);

  const err = state.fieldErrors ?? {};

  return (
    // React resets a form after its action; the key remounts it with what was submitted as the defaults.
    <form key={state.attempt ?? 0} action={formAction} noValidate>
      <input type="hidden" name="unitId" value={unitId} />
      <input type="hidden" name="submitKey" value={submitKey} />
      <input type="hidden" name="flagShown" value={flag} />
      <DialogHeader
        id="ovr-title"
        title="Request override"
        subtitle={<>{tenantName} · <span className="font-mono">{unit}</span> · engine result <span className={`font-medium ${FLAGS[flag].text}`}>{FLAGS[flag].label}</span></>}
        onClose={onCancel}
      />
      <div className="flex flex-col gap-5 px-6 py-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Proposed flag
          <select
            name="proposedFlag"
            defaultValue={state.values?.proposedFlag || options[0]}
            aria-invalid={Boolean(err.proposedFlag)}
            className="h-11 rounded-lg border border-[#c9d3dc] bg-white px-3 text-sm font-normal"
          >
            {options.map((f) => (
              <option key={f} value={f}>{FLAGS[f].label} · {FLAGS[f].category}</option>
            ))}
          </select>
          {err.proposedFlag && <span role="alert" className="text-[13px] font-normal text-flag-red-fg">{err.proposedFlag}</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Reason
          <textarea
            name="reason"
            rows={4}
            defaultValue={state.values?.reason}
            aria-invalid={Boolean(err.reason)}
            aria-describedby={err.reason ? "ovr-reason-error" : undefined}
            placeholder="Evidence the engine did not see, e.g. documents the tenant provided"
            className="resize-y rounded-lg border border-[#c9d3dc] px-3 py-2.5 text-sm font-normal"
          />
          {err.reason && <span id="ovr-reason-error" role="alert" className="text-[13px] font-normal text-flag-red-fg">{err.reason}</span>}
        </label>
        <div className="rounded-[10px] bg-canvas px-3.5 py-3 text-[13px] text-muted">
          The Housing Manager must approve this. Until then the engine result stays in force, and both are kept on record.
        </div>
        {err.form && <p role="alert" className="text-[13px] text-flag-red-fg">{err.form}</p>}
      </div>
      <div className="flex justify-end gap-2.5 border-t border-line-soft px-6 py-4">
        <button type="button" className={btnSecondary} onClick={onCancel}>Cancel</button>
        <SubmitOverride />
      </div>
    </form>
  );
}
