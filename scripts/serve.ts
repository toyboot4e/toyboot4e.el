#!/usr/bin/env bun

// Builds the site, then serves out/htdocs as Cloudflare Workers does, with the headers of its _headers file.
//
//   bun run serve [--port PORT] [--source DIR] [--no-build]
//
// --source goes to the build; --no-build serves the site as last built. index.html and style.css come straight from
// site/, so a reload shows their edits without a build.

import { readFileSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";
import { $ } from "bun";

interface Rule {
  prefix: string;
  headers: [string, string][];
}

const indented = /^\s/u;
const trailingStar = /\*$/u;
const notFound = 404;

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
function parseHeaders(text: string): Rule[] {
  const rules: Rule[] = [];
  const lines = text.split("\n").filter((l) => l.trim() && !l.trimStart().startsWith("#"));
  for (const line of lines) {
    if (indented.test(line)) {
      const at = line.indexOf(":");
      rules.at(-1)?.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    } else {
      rules.push({ prefix: line.trim().replace(trailingStar, ""), headers: [] });
    }
  }
  return rules;
}

const rules: Rule[] = parseHeaders(readFileSync(join(htdocs, "_headers"), "utf8"));

function headersOf(path: string): Headers {
  const headers = new Headers();
  const matching = rules.filter((r) => path.startsWith(r.prefix)).flatMap((r) => r.headers);
  for (const [name, value] of matching) {
    headers.set(name, value);
  }
  return headers;
}

async function serve(req: Request): Promise<Response> {
  const path = normalize(decodeURIComponent(new URL(req.url).pathname));
  const served = path.endsWith("/") ? `${path}index.html` : path;
  const file = Bun.file(join(live.has(served) ? site : htdocs, served));
  if (!(await file.exists())) {
    return new Response("Not found", { status: notFound });
  }
  return new Response(file, { headers: headersOf(path) });
}

const server: Bun.Server<undefined> = Bun.serve({ port: Number(values.port), fetch: serve });
console.error(`serving ${htdocs} at ${server.url}`);
