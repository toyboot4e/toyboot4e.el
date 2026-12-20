#!/usr/bin/env bun

// Serves out/htdocs as GitHub Pages does: without the headers for SharedArrayBuffer, which coi-serviceworker adds.
//
//   bun run serve [--port PORT]

import { join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { port: { type: "string", default: "8079" } } });
const htdocs = resolve(import.meta.dir, "../out/htdocs");

const server = Bun.serve({
  port: Number(values.port),
  async fetch(req) {
    const path = normalize(decodeURIComponent(new URL(req.url).pathname));
    const file = Bun.file(join(htdocs, path.endsWith("/") ? `${path}index.html` : path));
    return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
  },
});
console.error(`serving ${htdocs} at ${server.url}`);
