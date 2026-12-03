"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FlagBadge } from "@/components/FlagBadge";
import { FLAGS, FLAG_ORDER } from "@/lib/flags";
import type { FlagStatus } from "@/types/sprn";

export interface RegisterRow {
  id: string;
  unit: string;
  block: "A" | "B";
  name: string;
  household: string;
  pchi: string; // formatted on the server, e.g. "RM 738.46"
  arrears: string | null;
  flag: FlagStatus; // as displayed: an approved override's flag, else the engine's
  overridden?: boolean;
  change: string;
}

const inputClass = "h-10 rounded-lg border border-[#c9d3dc] bg-white px-3 text-sm";

export function TenantRegister({
  rows,
  initialFlag,
  limitLabel,
}: {
  rows: RegisterRow[];
  initialFlag: FlagStatus | null;
  limitLabel: string;
}) {
  const [query, setQuery] = useState("");
  const [block, setBlock] = useState<"ALL" | "A" | "B">("ALL");
  const [flag, setFlag] = useState<FlagStatus | "ALL">(initialFlag ?? "ALL");

  // Keep the filter in step when a KPI card changes the URL.
  const [lastInitial, setLastInitial] = useState(initialFlag);
  if (initialFlag !== lastInitial) {
    setLastInitial(initialFlag);
    setFlag(initialFlag ?? "ALL");
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (flag === "ALL" || r.flag === flag) &&
        (block === "ALL" || r.block === block) &&
        (!q || r.unit.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)),
    );
  }, [rows, query, block, flag]);

  return (
    <section aria-labelledby="register-title" className="flex flex-col rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-end gap-3 border-b border-line-soft px-5 py-4">
        <h2 id="register-title" className="flex-1 basis-48 self-center text-[17px] font-semibold">
          Tenant register
        </h2>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Search
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Unit or name"
            className={`${inputClass} w-60`}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Block
          <select value={block} onChange={(e) => setBlock(e.target.value as "ALL" | "A" | "B")} className={inputClass}>
            <option value="ALL">All blocks</option>
            <option value="A">Block A</option>
            <option value="B">Block B</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Flag
          <select value={flag} onChange={(e) => setFlag(e.target.value as FlagStatus | "ALL")} className={inputClass}>
            <option value="ALL">All flags</option>
            {FLAG_ORDER.map((f) => (
              <option key={f} value={f}>
                {FLAGS[f].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-sm">
          <thead>
            <tr className="bg-[#f7f9fa] text-left text-xs text-muted">
              <th scope="col" className="px-5 py-2.5 font-medium">Unit</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Tenant</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Household</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">PCHI / mo</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Arrears</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Flag</th>
              <th scope="col" className="px-3 py-2.5 font-medium">This quarter</th>
              <th scope="col" className="px-5 py-2.5"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-t border-line-soft">
                <td className="px-5 py-3 font-mono text-[13px]">{r.unit}</td>
                <td className="px-3 py-3">{r.name}</td>
                <td className="px-3 py-3 text-muted">{r.household}</td>
                <td className="px-3 py-3 text-right font-mono text-[13px]">{r.pchi}</td>
                <td className={`px-3 py-3 text-right font-mono text-[13px] ${r.arrears ? "" : "text-faint"}`}>
                  {r.arrears ?? "—"}
                </td>
                <td className="px-3 py-3"><FlagBadge flag={r.flag} />{r.overridden && <span className="ml-1.5 text-xs text-muted">override</span>}</td>
                <td className="px-3 py-3 text-[13px] text-muted">{r.change}</td>
                <td className="px-5 py-3 text-right">
                  <Link href={`/tenants/${r.id}`} className="inline-block px-1 py-2.5 font-medium text-teal no-underline hover:text-teal-dark">
                    Open dossier<span className="sr-only"> for {r.name}</span>
                  </Link>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-muted">No tenants match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap justify-between gap-2 border-t border-line-soft px-5 py-3 text-[13px] text-muted">
        <span>Showing {visible.length} of {rows.length} units · synthetic data</span>
        <span>B40 per-capita limit: {limitLabel}</span>
      </div>
    </section>
  );
}
