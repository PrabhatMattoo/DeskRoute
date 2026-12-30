import { serve } from "@hono/node-server";
import { env } from "./env.ts";
import { app } from "./app.ts";
import { closeDb } from "./db/client.ts";
import { startJobs } from "./jobs.ts";
import { log } from "./log.ts";
import { boss } from "./queue.ts";
import { getOwner } from "./repositories/owner.ts";
import { setupLink } from "./setup-link.ts";

await startJobs();

const server = serve({ fetch: app.fetch, port: env.PORT }, () => {
  log.info({ port: env.PORT }, "Started the API");
});

if (!(await getOwner())) {
  log.info({ setupLink }, "Opened sign-up to whoever has the setup link");
}

/**
 * The HTTP listener and the pool's sockets both hold the event loop open, so a
 * signal has to close them. SIGINT is Ctrl-C, SIGTERM is `concurrently`.
 */
let closing = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  // A second Ctrl-C while the first is still draining should not start a race.
  if (closing) return;
  closing = true;
  log.info({ signal }, "Began shutting down");

  const timer = setTimeout(() => {
    log.error("Could not close in 5 seconds");
    process.exit(1);
  }, 5_000);
  timer.unref();

  try {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    // A job cut short runs again, so only a moment is given to those under way.
    await boss.stop({ timeout: 2_000 });
    await closeDb();
  } catch (err) {
    log.error({ err }, "Could not shut down cleanly");
    process.exit(1);
  }

  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
