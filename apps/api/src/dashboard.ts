import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";

const FOLDER = fileURLToPath(new URL("../../web/dist", import.meta.url));

/** The built dashboard. In development there is no build, and Vite serves it instead. */
export const dashboard = new Hono();

if (existsSync(FOLDER)) {
  dashboard
    // Vite puts a hash of the content in these names, so a name never changes meaning.
    .use("/assets/*", async (c, next) => {
      await next();
      if (c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable");
    })
    .get("/assets/*", serveStatic({ root: FOLDER }), (c) => c.notFound())
    .use("*", async (c, next) => {
      await next();
      c.header("Cache-Control", "no-cache");
    })
    .get("*", serveStatic({ root: FOLDER }))
    // Every page is the same document, and the router in it reads the address.
    .get("*", serveStatic({ path: `${FOLDER}/index.html` }));
}
