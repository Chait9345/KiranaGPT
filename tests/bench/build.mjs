// Production build of the app that talks to the private bench, not to the live project.
import { spawnSync } from "node:child_process";
import { appEnv } from "./env.mjs";

const { status } = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit", env: { ...process.env, ...appEnv } });
process.exit(status ?? 1);
