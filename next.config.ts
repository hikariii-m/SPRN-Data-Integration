import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep production browser source maps off (book 4.4).
  productionBrowserSourceMaps: false,
};

export default nextConfig;
