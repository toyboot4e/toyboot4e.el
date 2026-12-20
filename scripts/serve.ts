#!/usr/bin/env bun

// Builds the site, then serves out/htdocs as Cloudflare Pages does, with the headers of its _headers file.
//
//   bun run serve [--port PORT] [--source DIR] [--no-build]
//
// --source goes to the build; --no-build serves the site as last built. index.html and style.css come straight from
// site/, so a reload shows their edits without a build.

import { readFileSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";
import { $ } from "bun";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "8079" },
    source: { type: "string" },
    "no-build": { type: "boolean" },
  },
});
const htdocs = resolve(import.meta.dir, "../out/htdocs");
const site = resolve(import.meta.dir, "../site");
const live = new Set(["/index.html", "/style.css"]);

if (!values["no-build"]) {
  const source = values.source ? ["--source", values.source] : [];
  await $`bun ${join(import.meta.dir, "build.ts")} ${source}`;
}

// The rules of a _headers file: a path, where a trailing * matches anything, then its indented headers
function parseHeaders(text: string): { prefix: string; headers: [string, string][] }[] {
  const rules: { prefix: string; headers: [string, string][] }[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push({ prefix: line.trim().replace(/\*$/, ""), headers: [] });
    else {
      const at = line.indexOf(":");
      rules.at(-1)?.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return rules;
}

const rules = parseHeaders(readFileSync(join(htdocs, "_headers"), "utf8"));

const server = Bun.serve({
  port: Number(values.port),
  async fetch(req) {
    const path = normalize(decodeURIComponent(new URL(req.url).pathname));
    const served = path.endsWith("/") ? `${path}index.html` : path;
    const file = Bun.file(join(live.has(served) ? site : htdocs, served));
    if (!(await file.exists())) return new Response("Not found", { status: 404 });
    const headers = new Headers();
    for (const rule of rules) if (path.startsWith(rule.prefix)) for (const [k, v] of rule.headers) headers.set(k, v);
    return new Response(file, { headers });
  },
});
console.error(`serving ${htdocs} at ${server.url}`);
