import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-16 sm:px-8">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted">That unit or page does not exist in this prototype.</p>
      <Link href="/" className="text-sm font-medium text-teal no-underline">← Back to dashboard</Link>
    </main>
  );
}
