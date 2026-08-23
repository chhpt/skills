/**
 * Start API + Vite dev server in parallel.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const api = Bun.spawn(["bun", "--watch", "server/index.ts"], {
  cwd: root,
  stdout: "inherit",
  stderr: "inherit",
  env: { ...process.env, PORT: process.env.PORT ?? "8787" },
});

const web = Bun.spawn(["bunx", "vite"], {
  cwd: root,
  stdout: "inherit",
  stderr: "inherit",
});

const shutdown = () => {
  api.kill();
  web.kill();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const [apiCode, webCode] = await Promise.all([api.exited, web.exited]);
process.exit(apiCode || webCode || 0);
