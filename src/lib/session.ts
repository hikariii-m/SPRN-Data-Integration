import "server-only";

// The acting role and the screen language, read on the server from the header's cookies.

import { cookies } from "next/headers";
import { LANG_COOKIE, parseLang, type Lang } from "@/i18n";
import { parseRole, ROLE_COOKIE, type Role } from "@/lib/roles";

export async function getRole(): Promise<Role> {
  return parseRole((await cookies()).get(ROLE_COOKIE)?.value);
}

export async function getLang(): Promise<Lang> {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}
