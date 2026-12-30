// packages.lock.json: the packages in the order the page lists them, each pinned to the commit that the build checks out

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const lockPath = join(import.meta.dir, "../packages.lock.json");
const fullCommit = /^[0-9a-f]{40}$/u;

// Why wasmacs cannot run a package's Try it: the page describes such a package only, and the image leaves it out
const obstacles = new Map<string, string>([
  ["mermaid-inline", "Not here: it needs a Mermaid CLI and a graphical frame"],
  ["forge-guard", "Not here: it needs network and a GitHub token"],
  ["magit-log-ci", "Not here: it needs network and the GitHub CLI"],
]);

function isFullCommit(commit: unknown): commit is string {
  return typeof commit === "string" && fullCommit.test(commit);
}

export function github(name: string): string {
  return `https://github.com/toyboot4e/${name}.el`;
}

export function obstacle(name: string): string | undefined {
  return obstacles.get(name);
}

export function readLock(): Map<string, string> {
  const json: unknown = JSON.parse(readFileSync(lockPath, "utf8"));
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    throw new Error(`${lockPath}: not an object`);
  }
  const lock = new Map<string, string>();
  for (const [name, commit] of Object.entries(json)) {
    if (!isFullCommit(commit)) {
      throw new Error(`${lockPath}: ${name} is not pinned to a full commit`);
    }
    lock.set(name, commit);
  }
  return lock;
}

export function writeLock(lock: Map<string, string>): void {
  for (const [name, commit] of lock) {
    if (!isFullCommit(commit)) {
      throw new Error(`${name}: ${commit} is not a full commit`);
    }
  }
  writeFileSync(lockPath, `${JSON.stringify(Object.fromEntries(lock), undefined, 2)}\n`);
}
