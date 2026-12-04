import Link from "next/link";
import { dict } from "@/i18n";
import { getLang } from "@/lib/session";

export default async function NotFound() {
  const t = dict(await getLang());
  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-16 sm:px-8">
      <h1 className="text-2xl font-semibold">{t.notFound.title}</h1>
      <p className="text-sm text-muted">{t.notFound.text}</p>
      <Link href="/" className="text-sm font-medium text-teal no-underline">{t.common.backToDashboard}</Link>
    </main>
  );
}
