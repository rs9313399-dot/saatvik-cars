import type { NextConfig } from "next";

const storageEndpoint = process.env.AWS_ENDPOINT_URL_S3;
const storageImagePatterns = storageEndpoint
  ? (() => {
      const endpoint = new URL(storageEndpoint);
      if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
        throw new Error('AWS_ENDPOINT_URL_S3 must use HTTP or HTTPS.');
      }

      return [{
        protocol: endpoint.protocol === 'https:' ? 'https' as const : 'http' as const,
        hostname: endpoint.hostname,
        ...(endpoint.port ? { port: endpoint.port } : {}),
        pathname: `${endpoint.pathname.replace(/\/+$/, '')}/car-images/**`,
      }];
    })()
  : [];

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    root: process.cwd(),
  },
  reactStrictMode: false,
  allowedDevOrigins: ['http://0.0.0.0:3000', 'http://localhost:3000', 'http://127.0.0.1:3000'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '**.unsplash.com' },
      ...storageImagePatterns,
    ],
  },
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
  ],
};

export default nextConfig;
