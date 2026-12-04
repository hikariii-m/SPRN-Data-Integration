"use client";

import { setRoleAction } from "@/app/role/actions";
import { dict, type Lang } from "@/i18n";
import { ROLES, type Role } from "@/lib/roles";

/** Header toggle between Officer and Housing Manager. The server decides what each may do. */
export function RoleSwitch({ role, lang }: { role: Role; lang: Lang }) {
  const t = dict(lang);
  return (
    <form action={setRoleAction} className="flex items-center gap-2 text-sm">
      <label htmlFor="role-switch" className="text-[#b9c7d3]">{t.layout.actingAs}</label>
      <select
        id="role-switch"
        name="role"
        defaultValue={role}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        title={t.layout.roleSwitchTitle}
        className="h-9 rounded-md border border-white/20 bg-white/10 px-2 text-sm text-white [&>option]:text-ink"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{t.roles[r]}</option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="h-9 rounded-md border border-white/20 px-2 text-white">{t.layout.switchButton}</button>
      </noscript>
    </form>
  );
}
