#!/usr/bin/env bun

// Builds the site into out/htdocs: the pinned wasmacs bundle, the user image made from the packages' READMEs, and the
// page that lists the packages.
//
//   bun run build [--source DIR]
//
// --source takes the packages from the NAME.el clones in DIR, as committed, instead of at the commits of
// packages.lock.json.

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { buildHome, type Demo } from "./home.ts";
import { localizeMedia } from "./media.ts";
import { github, obstacle } from "./packages.ts";
import { orgToHtml } from "./readme.ts";
import { fetchWasmacs, patchWasmacs } from "./wasmacs.ts";

// What the page lists of a package, in packages.json
interface Package {
  name: string;
  summary: string;
  media: string[];
  after: string;
  // Why the page has no Try it for it
  obstacle?: string | undefined;
  requires: string[];
  url: string;
}

// Cloudflare Pages takes up to 20,000 files of up to 25 MiB
const maxFiles = 20_000;
const maxFileSize = 26_214_400;

const { values } = parseArgs({ options: { source: { type: "string" } } });

const root = resolve(import.meta.dir, "..");
const out = join(root, "out");
const htdocs = join(out, "htdocs");
const site = join(root, "site");

rmSync(htdocs, { recursive: true, force: true });
mkdirSync(htdocs, { recursive: true });

cpSync(await fetchWasmacs(join(out, "cache")), join(htdocs, "wasmacs"), { recursive: true });
patchWasmacs(join(htdocs, "wasmacs"));

const demos: Demo[] = await buildHome(
  join(out, "home"),
  join(out, "home.wasifs"),
  values.source && resolve(values.source),
);
writeFileSync(join(htdocs, "home.wasifs.gz"), gzipSync(readFileSync(join(out, "home.wasifs")), { level: 9 }));
const packages: Package[] = await Promise.all(
  demos.map(async (r) => ({
    name: r.name,
    summary: orgToHtml(r.summary),
    media: await Promise.all(r.media.map((html) => localizeMedia(html, join(htdocs, "media"), "./media/"))),
    after: orgToHtml(r.tryIt.after),
    obstacle: obstacle(r.name),
    requires: r.requires,
    url: github(r.name),
  })),
);
writeFileSync(join(htdocs, "packages.json"), JSON.stringify(packages));

const bundle: Bun.BuildOutput = await Bun.build({ entrypoints: [join(site, "main.ts")], outdir: htdocs, minify: true });
if (!bundle.success) {
  throw new AggregateError(bundle.logs, "bundling the page failed");
}
cpSync(join(site, "index.html"), join(htdocs, "index.html"));
cpSync(join(site, "style.css"), join(htdocs, "style.css"));
cpSync(join(site, "_headers"), join(htdocs, "_headers"));

const files = readdirSync(htdocs, { recursive: true, encoding: "utf8" }).filter((f) =>
  statSync(join(htdocs, f)).isFile(),
);
const large = files.filter((f) => statSync(join(htdocs, f)).size > maxFileSize);
if (large.length > 0) {
  throw new Error(`over 25 MiB for Cloudflare Pages: ${large.join(", ")}`);
}
if (files.length > maxFiles) {
  throw new Error(`${files.length} files, over 20,000 for Cloudflare Pages`);
}
console.error(`built ${htdocs}: ${demos.map((r) => r.name).join(", ")}`);
