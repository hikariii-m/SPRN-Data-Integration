"use client";

import { setRoleAction } from "@/app/role/actions";
import { dict, type Lang } from "@/i18n";
import { ROLES, type Role } from "@/lib/roles";

/** Sidebar toggle between Officer and Housing Manager. The server decides what each may do. */
export function RoleSwitch({ role, lang }: { role: Role; lang: Lang }) {
  const t = dict(lang);
  return (
    <form action={setRoleAction} className="flex flex-col gap-1.5 text-xs text-muted">
      <label htmlFor="role-switch">{t.layout.actingAs}</label>
      <select
        id="role-switch"
        name="role"
        defaultValue={role}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        title={t.layout.roleSwitchTitle}
        className="h-10 rounded-[10px] border border-accent-border bg-white px-2.5 text-sm text-ink"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{t.roles[r]}</option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="h-9 rounded-[10px] border border-accent-border bg-white px-2 text-ink">{t.layout.switchButton}</button>
      </noscript>
    </form>
  );
}
