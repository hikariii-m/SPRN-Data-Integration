"use client";

// Shown when the root layout itself fails, e.g. the database cannot be reached.
// Generic text only; Next.js logs the real error on the server. In both
// languages: the language cookie cannot be read here (ticket 9).

import "./globals.css";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <main className="mx-auto flex max-w-xl flex-col gap-3 px-6 pt-24">
          <h1 className="text-2xl font-semibold">
            <span lang="ms">Modul SPRN tidak tersedia buat masa ini</span> / The SPRN module is unavailable right now
          </h1>
          <p lang="ms" className="text-sm text-muted">
            Rekod penyewa tidak dapat dimuatkan. Sila cuba lagi dalam seminit; jika masih berlaku, maklumkan kepada pemilik sistem.
          </p>
          <p className="text-sm text-muted">
            Tenant records could not be loaded. Please try again in a minute; if it keeps happening, tell the system owner.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-2 inline-flex h-11 w-fit items-center rounded-lg bg-teal px-4 text-sm font-medium text-white hover:bg-teal-dark"
          >
            <span lang="ms">Cuba lagi</span>&nbsp;/ Try again
          </button>
        </main>
      </body>
    </html>
  );
}
