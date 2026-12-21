#!/usr/bin/env bun

// Pins the packages in packages.lock.json to the HEAD of their repositories on GitHub.
//
//   bun run lock [NAME...]
//
// Moves every package, or each NAME. A NAME not in the file yet is added.

import { $ } from "bun";
import { github, readLock, writeLock } from "./packages.ts";

async function head(name: string): Promise<[string, string]> {
  const commit = (await $`git ls-remote ${github(name)} HEAD`.text()).split("\t")[0] ?? "";
  return [name, commit];
}

const lock: Map<string, string> = readLock();
const args: string[] = process.argv.slice(2);
const names: string[] = args.length > 0 ? args : [...lock.keys()];
const heads: [string, string][] = await Promise.all(names.map(head));
for (const [name, commit] of heads) {
  lock.set(name, commit);
}
writeLock(lock);
