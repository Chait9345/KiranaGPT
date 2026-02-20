import withPWAInit from "next-pwa";
import runtimeCaching from "next-pwa/cache.js";

const isDev = process.env.NODE_ENV === "development";

const withPWA = withPWAInit({
  dest: "public",
  disable: isDev,
  register: true,
  skipWaiting: true,
  runtimeCaching: [
    // Cache dashboard + inventory for offline access
    {
      urlPattern: ({ url }) => url.pathname.startsWith("/dashboard"),
      handler: "NetworkFirst",
      options: {
        cacheName: "pages-dashboard",
        expiration: { maxEntries: 20, maxAgeSeconds: 7 * 24 * 60 * 60 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      urlPattern: ({ url }) => url.pathname.startsWith("/inventory"),
      handler: "NetworkFirst",
      options: {
        cacheName: "pages-inventory",
        expiration: { maxEntries: 20, maxAgeSeconds: 7 * 24 * 60 * 60 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },

    // Default caching (static assets, images, etc.)
    ...runtimeCaching,
  ],
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactCompiler: true,
  turbopack: {},
  allowedDevOrigins: ["localhost", "127.0.0.1", "127.0.0.1:49406"],
  experimental: {
    serverActions: {
      allowedOrigins: ["localhost", "127.0.0.1", "127.0.0.1:49406"],
    },
  },
};

export default withPWA(nextConfig);
