"use server";

// The header's role switch. Stores the chosen role in a cookie that page
// scripts cannot read or change (httpOnly). Not a sign-in: anyone can switch.

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { parseRole, ROLE_COOKIE } from "@/lib/roles";

export async function setRoleAction(data: FormData): Promise<void> {
  const role = parseRole(typeof data.get("role") === "string" ? (data.get("role") as string) : undefined);
  (await cookies()).set(ROLE_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  revalidatePath("/", "layout");
}
