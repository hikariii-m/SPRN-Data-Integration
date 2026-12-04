// Smoke test checks 5 and 6 (SMOKE.md, ticket 10): opening this page fails on
// purpose, so the owner can see the polite error screen and find the error in
// the Vercel logs. It reads and changes nothing, and the message holds no data.

export const metadata = { robots: { index: false, follow: false } };

export default function DeliberateError(): never {
  throw new Error("Deliberate smoke-test error (SMOKE.md check 5). Nothing is wrong.");
}
