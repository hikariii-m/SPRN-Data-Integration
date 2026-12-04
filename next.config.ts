import type { NextConfig } from "next";

// Security headers on every response (ticket 10, decision B). No full
// Content-Security-Policy: Next.js needs per-request nonces for one, which is
// more machinery than a prototype on synthetic data needs (SECURITY.md).
const SECURITY_HEADERS = [
  // No other site may show these pages inside a frame (clickjacking).
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  // Browsers must not guess a file's type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Links to other sites carry no page address (unit codes are in our URLs).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Keep production browser source maps off (book 4.4).
  productionBrowserSourceMaps: false,
  // Do not announce the framework in every response.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
