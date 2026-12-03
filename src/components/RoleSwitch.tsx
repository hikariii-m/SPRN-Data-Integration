"use client";

import { setRoleAction } from "@/app/role/actions";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/roles";

/** Header toggle between Officer and Housing Manager. The server decides what each may do. */
export function RoleSwitch({ role }: { role: Role }) {
  return (
    <form action={setRoleAction} className="flex items-center gap-2 text-sm">
      <label htmlFor="role-switch" className="text-[#b9c7d3]">Acting as</label>
      <select
        id="role-switch"
        name="role"
        defaultValue={role}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        title="Prototype switch, not a sign-in: it shows who is acting. Real sign-in comes before any real data."
        className="h-9 rounded-md border border-white/20 bg-white/10 px-2 text-sm text-white [&>option]:text-ink"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{ROLE_LABEL[r]}</option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="h-9 rounded-md border border-white/20 px-2 text-white">Switch</button>
      </noscript>
    </form>
  );
}
