"use client";

// Shown when the root layout itself fails, e.g. the database cannot be reached.
// Generic text only; Next.js logs the real error on the server.

import "./globals.css";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <main className="mx-auto flex max-w-xl flex-col gap-3 px-6 pt-24">
          <h1 className="text-2xl font-semibold">The SPRN module is unavailable right now</h1>
          <p className="text-sm text-muted">
            Tenant records could not be loaded. Please try again in a minute; if it keeps happening, tell the system owner.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-2 inline-flex h-11 w-fit items-center rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
