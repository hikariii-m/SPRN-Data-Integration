"use server";

// The header's language switch (ticket 9). A viewing preference only: it
// changes no data, so it writes no audit entry (decision E).

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { LANG_COOKIE, parseLang } from "@/i18n";

export async function setLangAction(data: FormData): Promise<void> {
  const lang = parseLang(typeof data.get("lang") === "string" ? (data.get("lang") as string) : undefined);
  (await cookies()).set(LANG_COOKIE, lang, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}
