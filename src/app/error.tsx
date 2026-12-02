"use client";

// Shown when a page fails inside the normal layout. Generic text only; Next.js
// logs the real error on the server.

export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 px-6 pt-16">
      <h1 className="text-2xl font-semibold">This page could not be loaded</h1>
      <p className="text-sm text-muted">Please try again. If it keeps happening, tell the system owner.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-2 inline-flex h-11 w-fit items-center rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark"
      >
        Try again
      </button>
    </main>
  );
}
