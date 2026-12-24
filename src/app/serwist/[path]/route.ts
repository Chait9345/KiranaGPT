import { createSerwistRoute } from "@serwist/turbopack";

// A new deployment gets a new revision, so phones fetch the offline page again.
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? crypto.randomUUID();

// Files in /public are added by Serwist itself. Listing one here as well makes
// the worker crash on start.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  additionalPrecacheEntries: [{ url: "/offline", revision }],
  // The sample bills are only for trying things out, so phones do not download them.
  globIgnores: ["**/node_modules/**/*", "public/samples/**/*"],
  useNativeEsbuild: true,
});
