#!/usr/bin/env bun

// Builds the site into out/htdocs: the pinned wasmacs bundle, the user image made from the packages' READMEs, and the
// page that lists the packages.
//
//   bun run build [--source DIR]
//
// --source takes the packages from the NAME.el clones in DIR, as committed, instead of from GitHub.

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { buildHome } from "./home.ts";
import { localizeMedia } from "./media.ts";
import { orgToHtml } from "./readme.ts";
import { fetchWasmacs, patchWasmacs } from "./wasmacs.ts";

const { values } = parseArgs({ options: { source: { type: "string" } } });

const root = resolve(import.meta.dir, "..");
const out = join(root, "out");
const htdocs = join(out, "htdocs");
const site = join(root, "site");

rmSync(htdocs, { recursive: true, force: true });
mkdirSync(htdocs, { recursive: true });

cpSync(await fetchWasmacs(join(out, "cache")), join(htdocs, "wasmacs"), { recursive: true });
patchWasmacs(join(htdocs, "wasmacs"));

const demos = await buildHome(join(out, "home"), join(htdocs, "home.wasifs"), values.source && resolve(values.source));
const packages = [];
for (const r of demos) {
  packages.push({
    name: r.name,
    summary: orgToHtml(r.summary),
    media: await Promise.all(r.media.map((html) => localizeMedia(html, join(htdocs, "media"), "./media/"))),
    after: orgToHtml(r.tryIt.after),
    requires: r.requires,
    url: `https://github.com/toyboot4e/${r.name}.el`,
  });
}
writeFileSync(join(htdocs, "packages.json"), JSON.stringify(packages));

const bundle = await Bun.build({ entrypoints: [join(site, "main.ts")], outdir: htdocs, minify: true });
if (!bundle.success) throw new AggregateError(bundle.logs, "bundling the page failed");
cpSync(join(site, "index.html"), join(htdocs, "index.html"));
cpSync(join(site, "style.css"), join(htdocs, "style.css"));
cpSync(join(root, "node_modules/coi-serviceworker/coi-serviceworker.js"), join(htdocs, "coi-serviceworker.js"));
console.error(`built ${htdocs}: ${demos.map((r) => r.name).join(", ")}`);
