import { withSerwist } from "@serwist/turbopack";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactCompiler: true,
  turbopack: {},
  allowedDevOrigins: ["localhost", "127.0.0.1", "127.0.0.1:49406"],
  experimental: {
    serverActions: {
      // Bill photos are shrunk on the phone first. This leaves room for them.
      bodySizeLimit: "3mb",
      allowedOrigins: ["localhost", "127.0.0.1", "127.0.0.1:49406"],
    },
  },
};

export default withSerwist(nextConfig);
