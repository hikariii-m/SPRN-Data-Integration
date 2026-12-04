"use client";

// Shown when a page fails inside the normal layout. Generic text only; Next.js
// logs the real error on the server. In both languages: this page runs in the
// browser, which cannot read the language cookie (ticket 9).

export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 px-6 pt-16">
      <h1 className="text-2xl font-semibold">
        <span lang="ms">Halaman ini tidak dapat dimuatkan</span> / This page could not be loaded
      </h1>
      <p lang="ms" className="text-sm text-muted">Sila cuba lagi. Jika masih berlaku, maklumkan kepada pemilik sistem.</p>
      <p className="text-sm text-muted">Please try again. If it keeps happening, tell the system owner.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-2 inline-flex h-11 w-fit items-center rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark"
      >
        <span lang="ms">Cuba lagi</span>&nbsp;/ Try again
      </button>
    </main>
  );
}
