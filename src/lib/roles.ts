// Who may do what (ticket 8, decision A). The server checks every action
// against this table; screens only use it to hide what a role cannot do.
// The role comes from a toggle, not a sign-in: it says who is acting, it is
// not security (BRIEF: sign-in is Out; architecture.md §8.5).

export const ROLES = ["OFFICER", "MANAGER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = { OFFICER: "Officer", MANAGER: "Housing Manager" };

export type RoleAction = "sync" | "refer" | "override" | "decide";

const ALLOWED: Record<RoleAction, readonly Role[]> = {
  sync: ["OFFICER"],
  refer: ["OFFICER"],
  override: ["OFFICER"],
  decide: ["MANAGER"],
};

export function can(role: Role, action: RoleAction): boolean {
  return ALLOWED[action].includes(role);
}

/** The cookie holds only a role name; anything else means the default, Officer (decision B). */
export function parseRole(value: string | undefined): Role {
  return value === "MANAGER" ? "MANAGER" : "OFFICER";
}

/** What a refused attempt is told (decision D: nothing saved, no audit entry). */
export function wrongRoleMessage(action: RoleAction): string {
  const needed = ROLE_LABEL[ALLOWED[action][0]];
  const what = { sync: "run the sync", refer: "submit a referral", override: "request an override", decide: "decide this" }[action];
  return `Switch to the ${needed} to ${what}. Nothing was saved.`;
}

export const ROLE_COOKIE = "sprn_role";
