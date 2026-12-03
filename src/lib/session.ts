import "server-only";

// The acting role, read on the server from the toggle's cookie.

import { cookies } from "next/headers";
import { parseRole, ROLE_COOKIE, type Role } from "@/lib/roles";

export async function getRole(): Promise<Role> {
  return parseRole((await cookies()).get(ROLE_COOKIE)?.value);
}
