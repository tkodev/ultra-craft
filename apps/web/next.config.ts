import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@ultra-craft/ui", "@ultra-craft/api", "@ultra-craft/query"],
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ] }];
  },
  async redirects() {
    return [
      { source: '/configuration', destination: '/profiles', permanent: false },
      { source: '/device', destination: '/devices', permanent: false },
      { source: '/automation', destination: '/automations', permanent: false },
      { source: '/store', destination: '/marketplace', permanent: false },
      { source: '/widget', destination: '/', permanent: false },
      { source: '/experiments', destination: '/settings', permanent: false },
    ];
  },
  experimental: { agentUpgrade: false },
};

export default config;
