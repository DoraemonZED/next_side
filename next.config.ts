import type { NextConfig } from "next";
import { loadRuntimeEnv } from "./src/lib/runtimeEnv";

const nextConfig: NextConfig = {
  trailingSlash: true,
  output: 'standalone',
  // The reading edition is an independent static HTML document. Preserve
  // its own layout and /llm-learning/ URL without an iframe or React wrapper.
  async rewrites() {
    return [{ source: '/llm-learning/', destination: '/llm-learning/index.html' }];
  },
  async headers() {
    return [{
      source: '/games/sw.js',
      headers: [
        { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ]
    }, {
      source: '/llm-learning/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    }];
  },
  // Only the Docker build opts in to serialized page-data collection.
  ...(process.env.NEXT_BUILD_SINGLE_WORKER === '1' ? { experimental: { cpus: 1 } } : {}),
};

export default function config(phase: string): NextConfig {
  if (phase === "phase-production-build") process.env.SITE_BUILD = "1";
  else loadRuntimeEnv();
  return nextConfig;
}
