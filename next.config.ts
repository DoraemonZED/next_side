import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: true,
  output: 'standalone',
  // Only the Docker build opts in to serialized page-data collection.
  ...(process.env.NEXT_BUILD_SINGLE_WORKER === '1' ? { experimental: { cpus: 1 } } : {}),
};

export default nextConfig;
